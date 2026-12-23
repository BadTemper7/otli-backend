"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const sift = require("sift").default;
const access = require("../services/yardAccess.js");

const A = "a".repeat(24), B = "b".repeat(24), C = "c".repeat(24);
// Only the active-yard lookup is stubbed; the middleware and query logic are real.
require("../models/Yard.js").default.find = filter => ({ select: () => ({ lean: async () => (filter._id?.$in || [A, B, C]).map(_id => ({ _id })) }) });

async function filterFor(model, user, yardId = "") {
    const hooks = {};
    access.applyYardAccess({ pre(names, fn) { for (const n of [].concat(names)) hooks[n] = fn; } }, false, model);
    const req = { user, method: "GET", path: "/list", query: {}, get: () => yardId };
    let query = {};
    await new Promise((resolve, reject) => access.yardAccess(req, {}, err => err ? reject(err) : hooks.find.call({ getFilter: () => ({}), setQuery: q => { query = q; } }).then(resolve, reject)));
    // ObjectIds become strings so sift can compare them with plain fixtures.
    return sift(JSON.parse(JSON.stringify(query)));
}
const staff = assignedYards => ({ userType: "admin", role: "staff", assignedYards });
const row = (status, yard = null, extra = {}) => ({ status, yard, assignedArea: null, assignedBlock: null, plannedArea: null, plannedBlock: null, unassignedFromYard: null, ...extra });

for (const [model, pending] of [["Booking", "pending_admin_approval"], ["PreAdvice", "pending_admin_confirmation"]]) {
    test(`${model}: assigned staff see awaiting requests and only their own yards`, async () => {
        const sees = await filterFor(model, staff([A, B]));
        for (const r of [row(pending), row("rejected"), row(pending, A), row("confirmed", B)]) assert.ok(sees(r));
        for (const r of [row(pending, C), row("confirmed"), row(pending, null, { unassignedFromYard: C })]) assert.ok(!sees(r));
    });
    test(`${model}: no yards or a specific yard selection does not widen access`, async () => {
        assert.ok(!(await filterFor(model, staff([])))(row(pending)));
        assert.ok(!(await filterFor(model, staff([A]), A))(row(pending)));
    });
}
