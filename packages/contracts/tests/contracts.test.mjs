import test from "node:test";
import assert from "node:assert/strict";
import {
  ANNOTATION_STATUSES,
  CANVAS_PROTOCOL_VERSION,
  OBJECT_KINDS,
  PERMISSION_MODES,
  isAnnotationStatus,
  isObjectKind,
} from "../dist/index.js";

test("object kind guard accepts known kinds and rejects unknown values", () => {
  for (const kind of OBJECT_KINDS) {
    assert.equal(isObjectKind(kind), true);
  }
  assert.equal(isObjectKind("mesh"), false);
  assert.equal(isObjectKind(null), false);
});

test("annotation status guard matches SDD 04/23 states", () => {
  for (const status of ANNOTATION_STATUSES) {
    assert.equal(isAnnotationStatus(status), true);
  }
  assert.equal(isAnnotationStatus("pending"), false);
});

test("canvas protocol version and permission modes are exported", () => {
  assert.equal(CANVAS_PROTOCOL_VERSION, "0.1");
  assert.deepEqual([...PERMISSION_MODES], ["observe", "suggest", "controlled", "autonomous"]);
});
