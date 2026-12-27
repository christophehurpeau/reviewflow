import type {
  MongoStores,
  OrgTeamEmbed,
  UserDmSettings,
} from "@reviewflow/core";
import type { MessageCategory, NotificationTarget } from "@reviewflow/modules";

interface UserDmSettingsRef {
  orgId: number;
  userId: number;
}

const findOrCreate = async (
  mongoStores: MongoStores,
  { orgId, userId }: UserDmSettingsRef,
): Promise<UserDmSettings> => {
  const existing = await mongoStores.userDmSettings.findOne({ orgId, userId });
  if (existing) return existing;

  return mongoStores.userDmSettings.insertOne({
    _id: `${orgId}_${userId}`,
    orgId,
    userId,
    // oxlint-disable-next-line typescript/consistent-type-assertions
    settings: {} as UserDmSettings["settings"],
    silentTeams: [],
  });
};

interface SetDmSettingOptions extends UserDmSettingsRef {
  target: NotificationTarget;
  key: MessageCategory;
  value: boolean;
}

export const setDmSetting = async (
  mongoStores: MongoStores,
  { target, key, value, ...ref }: SetDmSettingOptions,
): Promise<void> => {
  const userDmSettings = await findOrCreate(mongoStores, ref);
  await mongoStores.userDmSettings.partialUpdateOne(userDmSettings, {
    $set:
      target === "feed"
        ? { feedSettings: { ...userDmSettings.feedSettings, [key]: value } }
        : { settings: { ...userDmSettings.settings, [key]: value } },
  });
};

const createSilencedUpdate = (team: OrgTeamEmbed, silenced: boolean) =>
  silenced
    ? { $addToSet: { silentTeams: team } }
    : { $pull: { silentTeams: { id: team.id } } };

const createFeedSilencedUpdate = (team: OrgTeamEmbed, silenced: boolean) =>
  silenced
    ? { $addToSet: { feedSilentTeamIds: team.id } }
    : { $pull: { feedSilentTeamIds: team.id } };

interface SetTeamSilencedOptions extends UserDmSettingsRef {
  target: NotificationTarget;
  team: OrgTeamEmbed;
  silenced: boolean;
}

export const setTeamSilenced = async (
  mongoStores: MongoStores,
  { target, team, silenced, ...ref }: SetTeamSilencedOptions,
): Promise<void> => {
  const userDmSettings = await findOrCreate(mongoStores, ref);
  const isSilencedAlready =
    target === "slack" &&
    silenced &&
    userDmSettings.silentTeams?.some(({ id }) => id === team.id);
  if (isSilencedAlready) return;
  await mongoStores.userDmSettings.partialUpdateOne(
    userDmSettings,
    target === "feed"
      ? createFeedSilencedUpdate(team, silenced)
      : createSilencedUpdate(team, silenced),
  );
};
