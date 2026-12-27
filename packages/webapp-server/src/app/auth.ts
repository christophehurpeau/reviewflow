import { Octokit } from "@octokit/rest";
import type { MongoStores } from "@reviewflow/core";
import type { WebappErrorCode } from "@reviewflow/modules";
import { webappErrorMessages } from "@reviewflow/modules";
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
  isCodeChallenge,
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
  returnTo?: string;
}

/** a path of the webapp only: anything else would make the sign in an open redirect */
const isWebappPath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !value.startsWith("/\\") &&
  value.length <= 200;

interface ParsedLoginState {
  nonce: unknown;
  vscodeState: VscodeAuthState | undefined;
  returnTo: string;
}

const parseLoginState = (rawState: unknown): ParsedLoginState => {
  const invalid = { nonce: undefined, vscodeState: undefined, returnTo: "/" };
  if (typeof rawState !== "string") return invalid;
  try {
    const parsed = JSON.parse(rawState) as Partial<LoginState> | null;
    return {
      nonce: parsed?.nonce,
      vscodeState: parseVscodeAuthState(parsed?.editor),
      returnTo: isWebappPath(parsed?.returnTo) ? parsed.returnTo : "/",
    };
  } catch {
    return invalid;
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
  error: WebappErrorCode,
): void => {
  if (vscodeState) {
    res.send(
      renderEditorHandoffPage(
        buildVscodeErrorRedirect(vscodeState, webappErrorMessages[error]),
      ),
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
      const returnTo = isWebappPath(req.query.returnTo)
        ? req.query.returnTo
        : undefined;
      // asked by an operation that needs a recent sign in: the session there is
      // not enough, github has to prove the account again
      const isReauthentication = req.query.reauth === "1";
      const codeChallenge = req.query.code_challenge;

      if (codeChallenge !== undefined && !isCodeChallenge(codeChallenge)) {
        res.status(400).send("Invalid code_challenge");
        return;
      }

      if (
        !vscodeState &&
        !isReauthentication &&
        (await getAuthInfoFromCookie(mongoStores, req, res))
      ) {
        res.redirect(webappUrl(returnTo ?? "/"));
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
                  codeChallenge,
                )
              : undefined,
            returnTo,
          } satisfies LoginState),
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  // `SameSite=Lax` sends the cookie on a link followed from another site, which
  // must not end the session
  router.get("/logout", (req, res, next) => {
    if (req.headers["sec-fetch-site"] === "cross-site") {
      res.redirect(webappUrl("/"));
      return;
    }
    next();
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
      const { nonce, vscodeState, returnTo } = parseLoginState(req.query.state);
      const isStartedHere = consumeOAuthNonce(
        req,
        res,
        githubOAuthNonceCookie,
        nonce,
      );

      if (req.query.error) {
        sendLoginError(res, vscodeState, "github-refused");
        return;
      }

      if (!isStartedHere) {
        // an error carries no token, so the editor may hear about it either way
        sendLoginError(res, vscodeState, "github-not-started-here");
        return;
      }

      const accessToken = await githubAuth.oauth2.getToken({
        code: req.query.code as string,
        redirect_uri: createRedirectUri(req),
      });

      if (!accessToken) {
        sendLoginError(res, vscodeState, "github-no-token");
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

      // signing in again replaces the session this browser had: left behind,
      // any copy of its cookie would stay valid
      const previousCookie: string | undefined = req.cookies[authCookieName];
      if (previousCookie) {
        await endAuthSession(
          mongoStores,
          previousCookie,
          req.headers["user-agent"],
          { keepGithubToken: authInfo.accessToken },
        );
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

      res.redirect(webappUrl(returnTo));
    } catch (error) {
      next(error);
    }
  });
}
