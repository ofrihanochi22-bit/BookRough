import { AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getCached, invalidate } from '../lib/requestCache';
import { httpError, makePost } from '../test/fixtures';
import { api } from './client';
import {
  CONVERSION_REQUEST_TIMEOUT_MS,
  createPost,
  deletePost,
  getPost,
  listPosts,
  retryConversion,
} from './posts';

function respondWith(data: unknown): InternalAxiosRequestConfig[] {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config);
    return { data, status: 200, statusText: '', headers: new AxiosHeaders(), config };
  };
  api.defaults.adapter = adapter;
  return seen;
}

const ok = (data: unknown) => ({ status: 'success', data });
const ID = '0b7f6c2e-9d4a-4c1e-8a35-5f2d9e1b7c40';

afterEach(() => {
  delete api.defaults.adapter;
  invalidate(['feed']);
});

/**
 * Answers the POST with `post` and each GET with `answerGet()`, so the
 * background feed re-read (offline-feed-new-post.md §2) can be steered.
 */
function postThenGet(
  post: unknown,
  answerGet: () => Promise<unknown>,
): InternalAxiosRequestConfig[] {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config);
    const data = config.method === 'post' ? ok({ post }) : ok(await answerGet());
    return { data, status: 200, statusText: '', headers: new AxiosHeaders(), config };
  };
  api.defaults.adapter = adapter;
  return seen;
}

describe('posts API module', () => {
  it('createPost posts the link and comment, quietly, and unwraps the post', async () => {
    // Arrange
    const post = makePost();
    const seen = respondWith(ok({ post }));

    // Act
    const result = await createPost(ID, { url: post.originalUrl, comment: null });

    // Assert
    expect(result).toEqual(post);
    expect(seen[0]).toMatchObject({
      method: 'post',
      url: `/communities/${ID}/posts`,
      skipErrorToast: true,
      timeout: CONVERSION_REQUEST_TIMEOUT_MS,
    });
    expect(JSON.parse(seen[0]!.data as string)).toEqual({ url: post.originalUrl, comment: null });
  });

  it('listPosts sends the cursor only when there is one', async () => {
    // Arrange
    const page = { posts: [makePost()], nextCursor: 'abc' };
    const seen = respondWith(ok(page));

    // Act
    const first = await listPosts(ID);
    await listPosts(ID, 'abc');

    // Assert
    expect(first).toEqual(page);
    expect(seen[0]).toMatchObject({ url: `/communities/${ID}/posts`, skipErrorToast: true });
    expect(seen[0]!.params).toBeUndefined();
    expect(seen[1]!.params).toEqual({ before: 'abc' });
  });

  it("retryConversion sends {automatic: true} for the sender's app, quietly", async () => {
    // Arrange
    const post = makePost();
    const seen = respondWith(ok({ post }));

    // Act
    await retryConversion(post.id, { automatic: true });

    // Assert
    expect(JSON.parse(seen[0]?.data as string)).toEqual({ automatic: true });
    expect(seen[0]).toMatchObject({ skipErrorToast: true, timeout: CONVERSION_REQUEST_TIMEOUT_MS });
  });

  it('retryConversion posts to the post and unwraps it', async () => {
    // Arrange
    const post = makePost();
    const seen = respondWith(ok({ post }));

    // Act
    const result = await retryConversion(post.id);

    // Assert
    expect(result).toEqual(post);
    expect(seen[0]).toMatchObject({
      method: 'post',
      url: `/posts/${post.id}/conversion`,
      timeout: CONVERSION_REQUEST_TIMEOUT_MS,
    });
  });

  it('deletePost sends a quiet DELETE to the post', async () => {
    // Arrange
    const seen = respondWith(ok(null));

    // Act
    await deletePost('post-1');

    // Assert
    expect(seen[0]).toMatchObject({
      method: 'delete',
      url: '/posts/post-1',
      skipErrorToast: true,
    });
  });

  it('getPost reads one post with its community, quietly', async () => {
    // Arrange
    const data = { post: makePost(), community: { id: ID, name: 'Friday Jazz' } };
    const seen = respondWith(ok(data));

    // Act
    const result = await getPost(data.post.id);

    // Assert
    expect(result).toEqual(data);
    expect(seen[0]).toMatchObject({ url: `/posts/${data.post.id}`, skipErrorToast: true });
  });
  describe('the feed re-read after a post (offline-feed-new-post.md)', () => {
    it('fetches the first feed page once and stores it as the feed', async () => {
      // Arrange
      const post = makePost();
      const page = { posts: [post], nextCursor: null };
      const seen = postThenGet(post, () => Promise.resolve(page));

      // Act
      await createPost(ID, { url: post.originalUrl, comment: null });

      // Assert
      await vi.waitFor(() => expect(getCached(`feed:${ID}`)).toEqual(page));
      const gets = seen.filter((config) => config.method === 'get');
      expect(gets).toHaveLength(1);
      expect(gets[0]).toMatchObject({ url: `/communities/${ID}/posts` });
      expect(gets[0]!.params).toBeUndefined();
    });

    it('still resolves the post, and stores nothing, when the re-read fails', async () => {
      // Arrange
      const post = makePost();
      let failed = false;
      postThenGet(post, () => {
        failed = true;
        return Promise.reject(httpError(404, 'Community not found.'));
      });

      // Act
      const result = await createPost(ID, { url: post.originalUrl, comment: null });

      // Assert
      expect(result).toEqual(post);
      await vi.waitFor(() => expect(failed).toBe(true));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(getCached(`feed:${ID}`)).toBeUndefined();
    });

    it('drops the answer when the feed was invalidated after the post', async () => {
      // Arrange
      const post = makePost();
      let answer: (page: unknown) => void = () => {};
      postThenGet(post, () => new Promise((resolve) => (answer = resolve)));
      await createPost(ID, { url: post.originalUrl, comment: null });

      // Act
      invalidate([`feed:${ID}`]);
      answer({ posts: [post], nextCursor: null });
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Assert
      expect(getCached(`feed:${ID}`)).toBeUndefined();
    });

    it('does not re-read the feed when the post fails', async () => {
      // Arrange
      const seen: InternalAxiosRequestConfig[] = [];
      api.defaults.adapter = async (config) => {
        seen.push(config);
        throw httpError(422, 'That link is not a track or album.');
      };

      // Act
      const attempt = createPost(ID, { url: 'https://example.com', comment: null });

      // Assert
      await expect(attempt).rejects.toBeDefined();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(seen.map((config) => config.method)).toEqual(['post']);
    });
  });
});
