import { AuthorizationCode } from "simple-oauth2";

if (!process.env.GITHUB_CLIENT_ID) {
  throw new Error("Missing env variable: GITHUB_CLIENT_ID");
}

if (!process.env.GITHUB_CLIENT_SECRET) {
  throw new Error("Missing env variable: GITHUB_CLIENT_SECRET");
}

export const clientId: string = process.env.GITHUB_CLIENT_ID;
export const clientSecret: string = process.env.GITHUB_CLIENT_SECRET;

export const oauth2 = new AuthorizationCode({
  client: {
    id: clientId,
    secret: clientSecret,
  },
  auth: {
    tokenHost: "https://github.com",
    tokenPath: "/login/oauth/access_token",
    authorizePath: "/login/oauth/authorize",
  },
});
