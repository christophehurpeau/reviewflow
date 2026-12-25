import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import { createEmptyReviews } from "../../pr-handlers/utils/groupReviewsWithState.ts";
import { setRepositoryArchived } from "./setRepositoryArchived.ts";

const archivedRepoId = 42;
const otherRepoId = 43;

interface PrFixture {
  repoId: number;
  number: number;
  isClosed: boolean;
}

describe("setRepositoryArchived", () => {
  let stores: TestMongoStores;

  const insertPr = ({
    repoId,
    number,
    isClosed,
  }: PrFixture): Promise<ReviewflowPr> =>
    stores.prs.insertOne({
      account: { id: 1, login: "reviewflow", type: "Organization" },
      repo: { id: repoId, name: `repo-${repoId}` },
      pr: { number },
      commentId: number,
      title: `PR ${number}`,
      isDraft: false,
      isClosed,
      reviews: createEmptyReviews(),
      assignees: [],
    });

  const readStoredPrs = async (): Promise<PrFixture[]> => {
    const prs = await stores.prs.findAll({}, { "repo.id": 1, "pr.number": 1 });
    return prs.map(({ repo, pr, isClosed }) => ({
      repoId: repo.id,
      number: pr.number,
      isClosed,
    }));
  };

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  beforeEach(async () => {
    await stores.prs.deleteMany({});
    await Promise.all([
      insertPr({ repoId: archivedRepoId, number: 1, isClosed: false }),
      insertPr({ repoId: archivedRepoId, number: 2, isClosed: true }),
      insertPr({ repoId: otherRepoId, number: 1, isClosed: false }),
    ]);
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("drops the open pull requests of an archived repository and keeps its closed ones", async () => {
    await setRepositoryArchived({
      mongoStores: stores,
      repositoryId: archivedRepoId,
      archived: true,
    });

    expect(await readStoredPrs()).toEqual([
      { repoId: archivedRepoId, number: 2, isClosed: true },
      { repoId: otherRepoId, number: 1, isClosed: false },
    ]);
  });

  it("keeps every pull request when unarchived", async () => {
    await setRepositoryArchived({
      mongoStores: stores,
      repositoryId: archivedRepoId,
      archived: false,
    });

    expect(await readStoredPrs()).toHaveLength(3);
  });
});
