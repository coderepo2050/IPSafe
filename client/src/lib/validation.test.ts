/**
 * Unit tests — profile-name vs DB-name validation rules.
 * Run: npm run test:unit
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BLANK_NAME_ERROR_MESSAGE,
  DB_NAME_ERROR_MESSAGE,
  DB_NAME_SPACES_ERROR_MESSAGE,
  DOUBLE_SPACE_ERROR_MESSAGE,
  EDGE_SPACE_ERROR_MESSAGE,
  PROFILE_NAME_ERROR_MESSAGE,
  validateDbName,
  validateProfileName,
} from "./validation";

describe("validateDbName", () => {
  it("leaves a truly empty value to the required check", () => {
    assert.equal(validateDbName(""), "");
  });

  it("accepts lowercase identifiers", () => {
    for (const name of ["abc", "my_table", "vectors_v2", "a" + "b".repeat(39)]) {
      assert.equal(validateDbName(name), "", name);
    }
  });

  it("rejects space-only, leading, trailing and inner spaces", () => {
    for (const name of [" ", "     ", " my_table", "my_table ", "my table", "my\ttable"]) {
      assert.equal(validateDbName(name), DB_NAME_SPACES_ERROR_MESSAGE, JSON.stringify(name));
    }
  });

  it("rejects uppercase, hyphens, bad starts and bad lengths", () => {
    for (const name of ["My_table", "my-table", "_table", "1table", "ab", "a" + "b".repeat(40)]) {
      assert.equal(validateDbName(name), DB_NAME_ERROR_MESSAGE, name);
    }
  });
});

describe("validateProfileName", () => {
  it("leaves a truly empty value to the required check", () => {
    assert.equal(validateProfileName(""), "");
  });

  it("rejects a space-only value", () => {
    assert.equal(validateProfileName("    "), BLANK_NAME_ERROR_MESSAGE);
  });

  it("accepts display names with case, single spaces and hyphens", () => {
    for (const name of ["My Profile Name", "InvoiceExtractionV2", "pdf-parser_1", "Parser - v2", "A b"]) {
      assert.equal(validateProfileName(name), "", name);
    }
  });

  it("rejects leading or trailing spaces", () => {
    for (const name of [" tesr", "   tesr", "tesr ", " My Name "]) {
      assert.equal(validateProfileName(name), EDGE_SPACE_ERROR_MESSAGE, JSON.stringify(name));
    }
  });

  it("rejects double spaces between words", () => {
    for (const name of ["My  Profile", "My   Profile Name"]) {
      assert.equal(validateProfileName(name), DOUBLE_SPACE_ERROR_MESSAGE, JSON.stringify(name));
    }
  });

  it("rejects bad starts, special characters and bad lengths", () => {
    for (const name of ["_test", "1abc", "A", "ab", "a/b/c", "name.v2", "a".repeat(61)]) {
      assert.equal(validateProfileName(name), PROFILE_NAME_ERROR_MESSAGE, name);
    }
  });
});
