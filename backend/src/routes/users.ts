import { Router } from 'express';

import { deleteAvatar, getAvatar, putAvatar } from '../controllers/avatar.controller.js';
import { listMine } from '../controllers/bookmark.controller.js';
import {
  displayNameAvailability,
  tutorialSeen,
  updateMe,
  useGooglePicture,
} from '../controllers/user.controller.js';
import { profile, ratings, search } from '../controllers/profile.controller.js';
import { myStats } from '../controllers/stats.controller.js';
import { imageBody } from '../middleware/imageBody.js';
import { outreachLimit, signInLimit } from '../middleware/rateLimits.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const usersRouter: Router = Router();

// Guarded per route, not router-wide, so an unknown /users path still 404s.
usersRouter.patch('/me', requireAuth, updateMe);
usersRouter.patch('/me/tutorial', requireAuth, tutorialSeen);
// Limited first: it counts by address, so no session lookup is needed to refuse.
usersRouter.post('/me/google-picture', signInLimit, requireAuth, useGooglePicture);
usersRouter.get('/me/bookmarks', requireAuth, listMine);
usersRouter.get('/me/stats', requireAuth, myStats);
// The raw body parser is on this route only (avatar-upload.md §4).
usersRouter.put('/me/avatar', requireAuth, outreachLimit, imageBody, putAvatar);
usersRouter.delete('/me/avatar', requireAuth, deleteAvatar);
usersRouter.get('/display-name-availability', requireAuth, displayNameAvailability);
usersRouter.get('/search', requireAuth, search);
// After every literal path above, so `me` or `search` never reads as an id.
usersRouter.get('/:userId', requireAuth, profile);
usersRouter.get('/:userId/ratings', requireAuth, ratings);
usersRouter.get('/:userId/avatar', requireAuth, getAvatar);
