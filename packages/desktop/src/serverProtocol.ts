/** What `serverProcess.ts` and the server's utility process tell each other. */
export type ServerCommand =
  | {
      type: "start";
      port: number;
      distDirectory: string;
      allowDevOrigins: boolean;
    }
  | { type: "stop" }
  /** comes with the port which talks to the process */
  | { type: "analysisStarted"; id: number }
  | { type: "analysisExited"; id: number; code: number | null };

export type ServerEvent =
  | { type: "listening"; url: string }
  /** `code` is the one of the listen error, `EADDRINUSE` */
  | { type: "failed"; code: string | null; message: string }
  /** the writes are done: it may still wait for git */
  | { type: "closed" }
  | { type: "startAnalysis"; id: number }
  | { type: "killAnalysis"; id: number };
