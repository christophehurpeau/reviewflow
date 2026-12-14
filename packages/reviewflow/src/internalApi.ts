import type { AccountOptionsChangedBy, AccountType } from "@reviewflow/core";
import { isOrgInstallationActive } from "@reviewflow/core";
import type { NextFunction, Request, Response, Router } from "express";
import express from "express";
import type { Probot } from "probot";
import { AccountOptionsWriteRefusalError } from "./account-options/AccountOptionsWriteRefusalError.ts";
import {
  parseAccountOptionsInput,
  resolveAccountOptionsInput,
} from "./account-options/accountOptionsInput.ts";
import {
  enableRepositorySync,
  overwriteSyncRepository,
  removeRepositorySync,
  saveAccountOptions,
} from "./account-options/writeAccountOptions.ts";
import type { AppContext } from "./context/AppContext.ts";
import { getExistingAccountContext } from "./context/accountContext.ts";
import { resyncOrg } from "./events/account-handlers/actions/resyncOrg.ts";
import { syncUser } from "./events/account-handlers/actions/syncUser.ts";
import { syncRepository } from "./events/repository-handlers/actions/syncRepository.ts";
import { deleteRepositoryData } from "./events/repository-handlers/utils/deleteRepositoryData.ts";
import { hasInternalApiSecret } from "./internalApiSecret.ts";

/**
 * Server to server routes for the webapp server: it holds no github app
 * credentials and runs in another process, so anything needing the installation
 * octokit or the account contexts cached here goes through this router.
 */

const readNumber = (value: unknown): number | undefined => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

type OrgMemberRole = "admin" | "member";

interface InstalledAccount {
  type: AccountType;
  installationId: number;
}

/** who asked for the write in the webapp, checked there as an owner of the account */
const readChangedBy = (value: unknown): AccountOptionsChangedBy | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const id = readNumber("id" in value ? value.id : undefined);
  const login = readString("login" in value ? value.login : undefined);
  if (!id || !login) return undefined;
  return { id, login, at: new Date(), via: "webapp" };
};

export default function internalApiRouter(
  probot: Probot,
  { mongoStores }: AppContext,
): Router {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    throw new Error("Missing env variable: INTERNAL_API_SECRET");
  }

  const router = express.Router();

  router.use(express.json());

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (!hasInternalApiSecret(req.headers.authorization, secret)) {
      res.status(401).json({ error: "Invalid internal api secret" });
      return;
    }

    next();
  });

  router.post("/sync/org", (req, res, next) => {
    const orgId = readNumber(req.body?.orgId);
    if (!orgId) {
      res.status(400).json({ error: "Invalid orgId" });
      return;
    }

    (async () => {
      const org = await mongoStores.orgs.findByKey(orgId);
      if (!org?.installationId) {
        res
          .status(404)
          .json({ error: "Reviewflow is not installed on this organization" });
        return;
      }

      const octokit = await probot.auth(org.installationId);
      await resyncOrg(mongoStores, octokit, org.installationId, {
        id: org._id,
        login: org.login,
      });

      res.status(204).end();
    })().catch(next);
  });

  router.post("/sync/user", (req, res, next) => {
    const userId = readNumber(req.body?.userId);
    if (!userId) {
      res.status(400).json({ error: "Invalid userId" });
      return;
    }

    (async () => {
      const user = await mongoStores.users.findByKey(userId);
      if (!user?.installationId) {
        res
          .status(404)
          .json({ error: "Reviewflow is not installed for this user" });
        return;
      }

      const octokit = await probot.auth(user.installationId);

      await syncUser(mongoStores, octokit.rest, user.installationId, {
        id: user._id,
        login: user.login,
      });

      res.status(204).end();
    })().catch(next);
  });

  router.post("/sync/repository", (req, res, next) => {
    const repositoryId = readNumber(req.body?.repositoryId);
    if (!repositoryId) {
      res.status(400).json({ error: "Invalid repositoryId" });
      return;
    }

    (async () => {
      const repository = await mongoStores.repositories.findByKey(repositoryId);
      if (!repository) {
        res.status(404).json({ error: "Unknown repository" });
        return;
      }

      const account =
        repository.account.type === "Organization"
          ? await mongoStores.orgs.findByKey(repository.account.id)
          : await mongoStores.users.findByKey(repository.account.id);

      if (!account?.installationId) {
        res
          .status(404)
          .json({ error: "Reviewflow is not installed for this account" });
        return;
      }

      const octokit = await probot.auth(account.installationId);

      await syncRepository({ mongoStores, octokit, repository });

      res.status(204).end();
    })().catch(next);
  });

  router.post("/cleanup/repository", (req, res, next) => {
    const repositoryId = readNumber(req.body?.repositoryId);
    if (!repositoryId) {
      res.status(400).json({ error: "Invalid repositoryId" });
      return;
    }

    (async () => {
      await deleteRepositoryData({ mongoStores, repositoryId });
      res.status(204).end();
    })().catch(next);
  });

  // read live from github on every call: it gates org-wide settings, and the
  // synced members carry no role. GitHub reads the membership by login, which
  // another account can hold since: the role counts only for `userId`
  router.post("/org/member-role", (req, res, next) => {
    const orgId = readNumber(req.body?.orgId);
    const userId = readNumber(req.body?.userId);
    const userLogin = readString(req.body?.userLogin);
    if (!orgId || !userId || !userLogin) {
      res.status(400).json({ error: "Invalid orgId, userId or userLogin" });
      return;
    }

    (async () => {
      const org = await mongoStores.orgs.findByKey(orgId);
      if (!org?.installationId) {
        res.status(404).json({ error: "Unknown organization" });
        return;
      }

      const octokit = await probot.auth(org.installationId);
      const role = await octokit.rest.orgs
        .getMembershipForUser({ org: org.login, username: userLogin })
        .then(({ data }): OrgMemberRole | null => {
          if (data.state !== "active") return null;
          if (Number(data.user?.id) !== userId) return null;
          return data.role === "admin" ? "admin" : "member";
        })
        .catch((error: unknown) => {
          if (isNotFound(error)) return null;
          throw error;
        });

      res.status(200).json({ role });
    })().catch(next);
  });

  const findInstalledAccount = async (
    accountId: number,
  ): Promise<InstalledAccount | undefined> => {
    const org = await mongoStores.orgs.findByKey(accountId);
    if (org) {
      return org.installationId && isOrgInstallationActive(org)
        ? { type: "Organization", installationId: org.installationId }
        : undefined;
    }
    const user = await mongoStores.users.findByKey(accountId);
    return user?.installationId
      ? { type: "User", installationId: user.installationId }
      : undefined;
  };

  const runAccountOptionsWrite = (
    res: Response,
    next: NextFunction,
    write: () => Promise<void>,
  ): void => {
    write()
      .then(() => {
        res.status(204).end();
      })
      .catch((error: unknown) => {
        if (error instanceof AccountOptionsWriteRefusalError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      });
  };

  const notInstalledError = "Reviewflow is not installed for this account";

  router.post("/account/options", (req, res, next) => {
    const accountId = readNumber(req.body?.accountId);
    const changedBy = readChangedBy(req.body?.changedBy);
    if (!accountId || !changedBy) {
      res.status(400).json({ error: "Invalid accountId or changedBy" });
      return;
    }
    const parsed = parseAccountOptionsInput(req.body?.options);
    if (!parsed.valid) {
      res.status(400).json({ error: `Invalid options: ${parsed.reason}` });
      return;
    }

    runAccountOptionsWrite(res, next, async () => {
      const account = await findInstalledAccount(accountId);
      if (!account) {
        throw new AccountOptionsWriteRefusalError(404, notInstalledError);
      }
      const octokit = await probot.auth(account.installationId);
      const options = await resolveAccountOptionsInput(octokit, parsed.input);
      await saveAccountOptions({
        mongoStores,
        octokit,
        accountId,
        accountType: account.type,
        options,
        changedBy,
      });
    });
  });

  router.post("/account/options/repository-sync", (req, res, next) => {
    const accountId = readNumber(req.body?.accountId);
    const changedBy = readChangedBy(req.body?.changedBy);
    const repositoryId =
      req.body?.repositoryId === null
        ? null
        : readNumber(req.body?.repositoryId);
    if (!accountId || !changedBy || repositoryId === undefined) {
      res
        .status(400)
        .json({ error: "Invalid accountId, repositoryId or changedBy" });
      return;
    }

    runAccountOptionsWrite(res, next, async () => {
      if (repositoryId === null) {
        await removeRepositorySync(mongoStores, accountId);
        return;
      }
      const account = await findInstalledAccount(accountId);
      if (!account) {
        throw new AccountOptionsWriteRefusalError(404, notInstalledError);
      }
      const octokit = await probot.auth(account.installationId);
      await enableRepositorySync({
        mongoStores,
        octokit,
        accountId,
        accountType: account.type,
        repositoryId,
        changedBy,
      });
    });
  });

  router.post(
    "/account/options/repository-sync/overwrite",
    (req, res, next) => {
      const accountId = readNumber(req.body?.accountId);
      const changedBy = readChangedBy(req.body?.changedBy);
      if (!accountId || !changedBy) {
        res.status(400).json({ error: "Invalid accountId or changedBy" });
        return;
      }

      runAccountOptionsWrite(res, next, async () => {
        const account = await findInstalledAccount(accountId);
        if (!account) {
          throw new AccountOptionsWriteRefusalError(404, notInstalledError);
        }
        const octokit = await probot.auth(account.installationId);
        await overwriteSyncRepository({ mongoStores, octokit, accountId });
      });
    },
  );

  router.post("/slack/org-installed", (req, res, next) => {
    const orgId = readNumber(req.body?.orgId);
    const orgLogin = readString(req.body?.orgLogin);
    if (!orgId || !orgLogin) {
      res.status(400).json({ error: "Invalid orgId or orgLogin" });
      return;
    }

    (async () => {
      const accountContext = await getExistingAccountContext({
        type: "Organization",
        id: orgId,
        login: orgLogin,
      });
      await accountContext?.initSlack();
      res.status(204).end();
    })().catch(next);
  });

  router.post("/slack/member-linked", (req, res, next) => {
    const orgId = readNumber(req.body?.orgId);
    const orgLogin = readString(req.body?.orgLogin);
    const userId = readNumber(req.body?.userId);
    if (!orgId || !orgLogin || !userId) {
      res.status(400).json({ error: "Invalid org or user" });
      return;
    }

    (async () => {
      const accountContext = await getExistingAccountContext({
        type: "Organization",
        id: orgId,
        login: orgLogin,
      });
      await accountContext?.slack.updateSlackMember(userId);
      res.status(204).end();
    })().catch(next);
  });

  return router;
}
