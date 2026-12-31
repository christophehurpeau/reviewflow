import nock from "nock";

// Run before every test file: only what they all need. The probot app and its
// fixtures are in `setup.ts`, imported by the tests that use them, since
// loading every event handler costs each file more than most of their tests.
process.env.REVIEWFLOW_NAME = "reviewflow-dev";

nock.disableNetConnect();
