import type { AccountInfo, MongoStores } from "@reviewflow/core";

type AccountStore = MongoStores["orgs"] | MongoStores["users"];

type AccountLogin = Pick<AccountInfo, "id" | "login">;

const getAccountStore = (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): AccountStore =>
  accountInfo.type === "Organization" ? mongoStores.orgs : mongoStores.users;

// a rename is not activity: it must not postpone retention
const notActivity = { touchUpdated: false };

/**
 * GitHub lets anyone register a renamed account's login at once, while the
 * stored document of the renamed account keeps it until its next event. The
 * login index is unique, so that stale holder gets a login no GitHub account
 * can have (`~` is not allowed in one) before `account` takes it.
 */
export const releaseStaleLogin = async (
  store: AccountStore,
  account: AccountLogin,
): Promise<void> => {
  const staleHolder = await store.findOne({
    login: account.login,
    _id: { $ne: account.id },
  });
  if (!staleHolder) return;

  await store.partialUpdateByKey(staleHolder._id, {
    $set: { login: `${account.login}~stale-${staleHolder._id}` },
  });
};

const updateRepositoriesFullName = async (
  mongoStores: MongoStores,
  account: AccountLogin,
): Promise<void> => {
  const repositories = await mongoStores.repositories.findAll({
    "account.id": account.id,
  });

  await Promise.all(
    repositories.map(async (repository) => {
      const fullName = `${account.login}/${repository.fullName.slice(
        repository.fullName.indexOf("/") + 1,
      )}`;
      if (fullName === repository.fullName) return;

      await Promise.all([
        mongoStores.repositories.partialUpdateByKey(
          repository._id,
          { $set: { fullName } },
          undefined,
          notActivity,
        ),
        // pull requests opened from the repository itself, not from a fork
        mongoStores.prs.partialUpdateMany(
          {
            "account.id": account.id,
            "repo.id": repository._id,
            headRepoFullName: repository.fullName,
          },
          { $set: { headRepoFullName: fullName } },
          notActivity,
        ),
      ]);
    }),
  );
};

const updateLoginEmbeds = async (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): Promise<void> => {
  const { id, login } = accountInfo;
  const accountCriteria = { "account.id": id };
  const setAccountLogin = { $set: { "account.login": login } };

  await Promise.all([
    updateRepositoriesFullName(mongoStores, accountInfo),
    mongoStores.repositories.partialUpdateMany(
      accountCriteria,
      setAccountLogin,
      notActivity,
    ),
    mongoStores.labels.partialUpdateMany(
      accountCriteria,
      setAccountLogin,
      notActivity,
    ),
    mongoStores.prs.partialUpdateMany(
      accountCriteria,
      setAccountLogin,
      notActivity,
    ),
    mongoStores.slackSentMessages.partialUpdateMany(
      accountCriteria,
      setAccountLogin,
      notActivity,
    ),
    mongoStores.notifications.partialUpdateMany(
      accountCriteria,
      setAccountLogin,
      notActivity,
    ),
    accountInfo.type === "Organization"
      ? Promise.all([
          mongoStores.orgTeams.partialUpdateMany(
            { "org.id": id },
            { $set: { "org.login": login } },
            notActivity,
          ),
          mongoStores.orgMembers.partialUpdateMany(
            { "org.id": id },
            { $set: { "org.login": login } },
            notActivity,
          ),
        ])
      : Promise.all([
          mongoStores.orgMembers.partialUpdateMany(
            { "user.id": id },
            { $set: { "user.login": login } },
            notActivity,
          ),
          mongoStores.notifications.partialUpdateMany(
            { "recipient.id": id },
            { $set: { "recipient.login": login } },
            notActivity,
          ),
          mongoStores.notifications.partialUpdateMany(
            { "requestedBy.id": id },
            { $set: { "requestedBy.login": login } },
            notActivity,
          ),
        ]),
  ]);
};

/**
 * Writes the login of the event on the stored account and on the documents
 * embedding it, after a rename. The account's own login is written last: it
 * marks the rename as done, so a failure half-way is retried on the next event.
 */
export const syncAccountLogin = async (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): Promise<void> => {
  const store = getAccountStore(mongoStores, accountInfo);
  const account = await store.findByKey(accountInfo.id);
  if (!account || account.login === accountInfo.login) return;

  await releaseStaleLogin(store, accountInfo);
  await updateLoginEmbeds(mongoStores, accountInfo);
  await store.partialUpdateByKey(accountInfo.id, {
    $set: { login: accountInfo.login },
  });
};
