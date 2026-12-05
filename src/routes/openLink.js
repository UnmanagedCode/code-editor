import express from 'express';
import { route } from '../http/route.js';
import { requireJson } from '../http/security.js';
import { answerOpenLink } from '../links/openFile.js';

/** The manifest's `handles` endpoint for `file` links. */
export const OPEN_LINK_PATH = '/cc/open-link';

// Mounted outside /api: cc calls it server to server with only a JSON content type (no x-code-editor header, no Origin),
// which the /api request guard would refuse. That is safe because both phases are pure functions of the body.
export function mountOpenLinkRoute(app, limits) {
  app.post(OPEN_LINK_PATH, express.json({ limit: limits.SMALL_BODY_LIMIT }), requireJson, route(async (req, res) => {
    res.json(answerOpenLink(req.body));
  }));
}
