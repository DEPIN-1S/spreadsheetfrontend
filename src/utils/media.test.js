import test from "node:test";
import assert from "node:assert/strict";
import { pdfFetchUrl } from "./media.js";

const env = {
    apiBase: "https://api.datsheets.in",
    r2PublicUrl: "https://pub-example.r2.dev"
};

test("pdf export fetches sheet images from the API host", () => {
    assert.equal(
        pdfFetchUrl("/uploads/images/bill.jpg", env),
        "https://api.datsheets.in/uploads/images/bill.jpg"
    );
    assert.equal(
        pdfFetchUrl("uploads/images/bill.jpg", env),
        "https://api.datsheets.in/uploads/images/bill.jpg"
    );
});

test("pdf export rewrites a public R2 URL onto the API host", () => {
    assert.equal(
        pdfFetchUrl("https://pub-example.r2.dev/uploads/images/bill.jpg", env),
        "https://api.datsheets.in/uploads/images/bill.jpg"
    );
});

test("pdf export leaves an unrelated absolute URL unchanged", () => {
    assert.equal(
        pdfFetchUrl("https://cdn.example.com/photo.jpg", env),
        "https://cdn.example.com/photo.jpg"
    );
});
