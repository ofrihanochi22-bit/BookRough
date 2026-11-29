import type { RequestHandler } from 'express';

import { sessionUser } from '../middleware/requireAuth.js';
import { getCommunityStats, getMyStats } from '../services/stats.service.js';
import { success } from '../utils/response.js';
import { parseCommunityId } from './community.controller.js';

/** GET /api/communities/:id/stats — UC-24, any current member (analytics.md §4.2). */
export const communityStats: RequestHandler = async (req, res, next) => {
  try {
    const communityId = parseCommunityId(req.params.id);
    res.status(200).json(success(await getCommunityStats(sessionUser(req), communityId)));
  } catch (error) {
    next(error);
  }
};

/** GET /api/users/me/stats — UC-24, the caller's own only (analytics.md §4.3). */
export const myStats: RequestHandler = async (req, res, next) => {
  try {
    res.status(200).json(success(await getMyStats(sessionUser(req))));
  } catch (error) {
    next(error);
  }
};
