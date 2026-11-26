import { describe, expect, it } from "vitest";
import { Interface } from "ethers";
import { explainError } from "./transaction-errors";

describe("États d’erreur des transactions", () => {
  it("distinguishes rejection from gas and RPC failures", () => {
    expect(explainError({ code: 4001 }).rejected).toBe(true);
    expect(explainError({ code: "ACTION_REJECTED" }).rejected).toBe(true);
    expect(explainError({ code: "INSUFFICIENT_FUNDS" })).toEqual({ rejected: false, message: expect.stringContaining("insuffisant") });
    expect(explainError({ code: "NETWORK_ERROR" })).toEqual({ rejected: false, message: expect.stringContaining("inaccessible") });
  });

  it("decodes errors from RPC providers and ethers", () => {
    const abi = new Interface(["error DuplicateExternalId(string externalId)", "error InvalidField(string field)"]);
    const data = abi.encodeErrorResult("DuplicateExternalId", ["CITY-X"]);
    expect(explainError({ info: { error: { data: { data } } } }, abi).message).toContain("CITY-X");
    expect(explainError({ revert: { name: "InvalidField", args: ["location"] } }).message).toContain("location");
  });
});
