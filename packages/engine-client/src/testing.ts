// `test/list` and `test/run` (contract §3; Glot ml-and-testing §4): the `test` blocks of a file.

export interface TestFailure {
  line: number;
  message: string;
}

export interface TestResult {
  name: string;
  line: number;
  /** `fail`: an expectation failed; `error`: a run-time error ended the test. */
  status: "pass" | "fail" | "error";
  failures: TestFailure[];
  error: TestFailure | null;
}

export interface TestRunResult {
  entry: string;
  tests: TestResult[];
  passed: number;
  failed: number;
}

export interface TestListResult {
  entry: string;
  tests: { name: string; line: number }[];
}
