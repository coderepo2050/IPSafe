/**
 * Unit tests — `type: "profile"` catalog fields (bugfix-registry-read-integrity:
 * kg-export graph_scope) and machine-account roles (consumer-app-access-ui).
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { catalogFieldsToInputFields, widgetForCatalogField } from "./strategyCatalog";
import { isMachineRole, roleLabel } from "../utils/roleUtils";

/** The live kg-export descriptor's field (captured 2026-10-07). */
const graphScope = {
  name: "graph_scope",
  type: "profile",
  profile_type: "kg_scope",
  required: true,
  description: "The kg_scope profile whose graph this export writes.",
};

describe("HO-10: graph_scope profile picker", () => {
  it("a profile field renders as a select, not free text", () => {
    assert.equal(widgetForCatalogField(graphScope), "select");
  });

  it("its options are the saved profiles of the named profile_type", () => {
    const fields = catalogFieldsToInputFields([graphScope], {
      profileOptions: { kg_scope: ["investment_kg"] },
    });
    assert.deepEqual(fields.graph_scope.options, ["investment_kg"]);
    assert.equal(fields.graph_scope.required, "always");
  });

  it("no saved profiles yet → no options, still a select", () => {
    const fields = catalogFieldsToInputFields([graphScope], {});
    assert.equal(fields.graph_scope.type, "select");
    assert.equal(fields.graph_scope.options, undefined);
  });

  it("other types are unchanged", () => {
    assert.equal(widgetForCatalogField({ name: "database", type: "string" }), "string");
    assert.equal(widgetForCatalogField({ name: "connection_id", type: "connection" }), "connection_profile");
  });
});

describe("HO-11: machine-account roles", () => {
  it("service and consumer are machine principals; humans are not", () => {
    assert.ok(isMachineRole("service"));
    assert.ok(isMachineRole("consumer"));
    assert.ok(!isMachineRole("admin"));
    assert.ok(!isMachineRole("engineer"));
    assert.ok(!isMachineRole(undefined));
  });

  it("role 'consumer' is labelled 'Consumer application' (the role_key is unchanged)", () => {
    assert.equal(roleLabel("consumer"), "Consumer application");
    assert.equal(roleLabel("service"), "Service account");
  });
});
