import { Octokit } from "@octokit/rest";
import type { MongoStores } from "@reviewflow/core";
import type { Request, Response, Router } from "express";
import type { SessionAuthInfo } from "../auth/authCookie.ts";
import {
  authCookieName,
  endAuthSession,
  secureCookie,
  signAuthCookie,
  verifyAuthCookie,
} from "../auth/authCookie.ts";
import * as githubAuth from "../auth/github.ts";
import type { OAuthNonceCookie } from "../auth/oauthNonce.ts";
import { consumeOAuthNonce, createOAuthNonce } from "../auth/oauthNonce.ts";
import { webappUrl } from "../webappUrl.ts";
import type { VscodeAuthState } from "./vscode-auth.ts";
import {
  buildVscodeAuthState,
  buildVscodeErrorRedirect,
  createVscodeRedirect,
  parseVscodeAuthState,
  renderEditorHandoffPage,
} from "./vscode-auth.ts";

export const githubOAuthNonceCookie: OAuthNonceCookie = {
  name: "github_oauth_nonce",
  path: "/app/login-response",
};

interface LoginState {
  nonce: string;
  /** the state built by buildVscodeAuthState, when an editor asked for the sign in */
  editor?: string;
}

const parseLoginState = (
  rawState: unknown,
): { nonce: unknown; vscodeState: VscodeAuthState | undefined } => {
  if (typeof rawState !== "string") {
    return { nonce: undefined, vscodeState: undefined };
  }
  try {
    const parsed = JSON.parse(rawState) as Partial<LoginState> | null;
    return {
      nonce: parsed?.nonce,
      vscodeState: parseVscodeAuthState(parsed?.editor),
    };
  } catch {
    return { nonce: undefined, vscodeState: undefined };
  }
};

const createRedirectUri = (req: Request): string => {
  const host = `http${secureCookie ? "s" : ""}://${req.hostname}${
    req.hostname === "localhost" ? `:${process.env.PORT || 3000}` : ""
  }`;
  return `${host}/app/login-response`;
};

const clearAuthCookie = (res: Response): void => {
  res.clearCookie(authCookieName, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: "lax",
  });
};

const getAuthInfoFromCookie = async (
  mongoStores: MongoStores,
  req: Request,
  res: Response,
): Promise<SessionAuthInfo | undefined> => {
  const cookie: string | undefined = req.cookies[authCookieName];
  if (cookie) {
    const authInfo = await verifyAuthCookie(
      mongoStores,
      cookie,
      req.headers["user-agent"],
    );
    if (authInfo) return authInfo;
  }

  clearAuthCookie(res);
  return undefined;
};

function createApi(accessToken: string): Octokit {
  return new Octokit({ auth: accessToken });
}

export const getUser = async (
  mongoStores: MongoStores,
  req: Request,
  res: Response,
): Promise<{
  authInfo: SessionAuthInfo;
  api: Octokit;
} | null> => {
  const authInfo = await getAuthInfoFromCookie(mongoStores, req, res);
  if (!authInfo) {
    res.redirect("/app/login");
    return null;
  }

  return {
    authInfo,
    api: createApi(authInfo.accessToken),
  };
};

const sendLoginError = (
  res: Response,
  vscodeState: VscodeAuthState | undefined,
  error: string,
): void => {
  if (vscodeState) {
    res.send(
      renderEditorHandoffPage(buildVscodeErrorRedirect(vscodeState, error)),
    );
    return;
  }
  res.redirect(webappUrl("/", { error }));
};

export default function auth(router: Router, mongoStores: MongoStores): void {
  router.get("/login", async (req: Request, res: Response, next) => {
    try {
      // the editor holds no cookie, so a session this browser happens to have
      // is not the one being asked for: it always goes through github
      const vscodeState =
        req.query.client === "vscode" && typeof req.query.state === "string"
          ? req.query.state
          : undefined;

      if (
        !vscodeState &&
        (await getAuthInfoFromCookie(mongoStores, req, res))
      ) {
        res.redirect(webappUrl("/"));
        return;
      }

      res.redirect(
        githubAuth.oauth2.authorizeURL({
          redirect_uri: createRedirectUri(req),
          scope: "read:user,repo",
          state: JSON.stringify({
            nonce: createOAuthNonce(res, githubOAuthNonceCookie),
            editor: vscodeState
              ? buildVscodeAuthState(
                  vscodeState,
                  // a build other than vscode stable answers to its own scheme
                  typeof req.query.scheme === "string"
                    ? req.query.scheme
                    : "vscode",
                )
              : undefined,
          } satisfies LoginState),
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  // clearing the cookie alone would leave any copy of it valid until it expires
  router.get("/logout", async (req, res, next) => {
    try {
      const cookie: string | undefined = req.cookies[authCookieName];
      if (cookie) {
        await endAuthSession(mongoStores, cookie, req.headers["user-agent"]);
      }
      clearAuthCookie(res);
      res.redirect(webappUrl("/", { loggedOut: "1" }));
    } catch (error) {
      next(error);
    }
  });

  router.get("/login-response", async (req, res, next) => {
    try {
      const { nonce, vscodeState } = parseLoginState(req.query.state);
      const isStartedHere = consumeOAuthNonce(
        req,
        res,
        githubOAuthNonceCookie,
        nonce,
      );

      if (req.query.error) {
        const error =
          typeof req.query.error_description === "string"
            ? req.query.error_description
            : "Authentication failed";
        sendLoginError(res, vscodeState, error);
        return;
      }

      if (!isStartedHere) {
        const error = "GitHub sign in expired or was not started here.";
        // an error carries no token, so the editor may hear about it either way
        sendLoginError(res, vscodeState, error);
        return;
      }

      const accessToken = await githubAuth.oauth2.getToken({
        code: req.query.code as string,
        redirect_uri: createRedirectUri(req),
      });

      if (!accessToken) {
        const error = "Could not get access token";
        sendLoginError(res, vscodeState, error);
        return;
      }

      const api = createApi(accessToken.token.access_token as string);
      const user = await api.users.getAuthenticated({});

      const authInfo = {
        id: user.data.id,
        login: user.data.login,
        accessToken: accessToken.token.access_token as string,
        time: Date.now(),
      };

      // the editor cannot read a cookie, and gets a token of its own instead
      if (vscodeState) {
        res.send(
          renderEditorHandoffPage(
            await createVscodeRedirect(mongoStores, authInfo, vscodeState),
          ),
        );
        return;
      }

      const token = await signAuthCookie(
        mongoStores,
        authInfo,
        req.headers["user-agent"],
      );

      res.cookie(authCookieName, token, {
        httpOnly: true,
        secure: secureCookie,
        sameSite: "lax",
      });

      res.redirect(webappUrl("/"));
    } catch (error) {
      next(error);
    }
  });
}
