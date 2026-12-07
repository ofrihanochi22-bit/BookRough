import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PENDING_NOTICE } from '../hooks/useRetryConversion';
import { cacheKeys } from '../lib/cacheKeys';
import { cacheSequence, setCached } from '../lib/requestCache';

import { useAuthStore } from '../stores/auth';
import {
  httpError,
  makePendingPost,
  makePost,
  makeSession,
  makeUser,
  networkError,
  resetAuthStore,
  setOnline,
} from '../test/fixtures';
import { CommunityFeed } from './CommunityFeed';

const { listPosts, createPost, retryConversion, deletePost } = vi.hoisted(() => ({
  listPosts: vi.fn(),
  createPost: vi.fn(),
  retryConversion: vi.fn(),
  deletePost: vi.fn(),
}));
vi.mock('../api/posts', () => ({ listPosts, createPost, retryConversion, deletePost }));
const { saveBookmark, toastSuccess } = vi.hoisted(() => ({
  saveBookmark: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock('../api/bookmarks', () => ({ saveBookmark, removeBookmark: vi.fn() }));
const { markTutorialSeen } = vi.hoisted(() => ({ markTutorialSeen: vi.fn() }));
vi.mock('../api/users', () => ({ markTutorialSeen }));
vi.mock('react-hot-toast', () => ({ default: { success: toastSuccess, error: vi.fn() } }));

const ID = '0b7f6c2e-9d4a-4c1e-8a35-5f2d9e1b7c40';
const TRACK = 'https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv';

const post = (n: number) => makePost({ id: `post-${n}`, title: `Song ${n}` });

function renderFeed() {
  const onGone = vi.fn();
  render(
    <MemoryRouter>
      <CommunityFeed communityId={ID} onGone={onGone} />
    </MemoryRouter>,
  );
  return { onGone };
}

const titles = () =>
  screen.queryAllByText(/^Song \d+$|^New song$/).map((element) => element.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  setOnline(true);
  useAuthStore
    .getState()
    .setSession(makeSession({ user: makeUser({ preferredService: 'DEEZER' }) }));
});

afterEach(() => {
  // Unmount first: resetting the store under a mounted feed re-renders it outside act.
  cleanup();
  resetAuthStore();
});

/** The composer starts collapsed to a pill (ui-redesign.md §5.2). */
async function openComposer() {
  await userEvent.click(await screen.findByRole('button', { name: 'Share a song or album' }));
}

describe('CommunityFeed', () => {
  it('shows post skeletons while loading', () => {
    // Arrange
    listPosts.mockReturnValue(new Promise(() => {}));

    // Act
    renderFeed();

    // Assert
    expect(screen.getByRole('status', { name: 'Loading posts' })).toBeInTheDocument();
    expect(listPosts).toHaveBeenCalledWith(ID);
  });

  it('invites the first post when the feed is empty', async () => {
    // Arrange
    listPosts.mockResolvedValue({ posts: [], nextCursor: null });

    // Act
    renderFeed();

    // Assert
    expect(await screen.findByText('Share the first song')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share a song or album' })).toBeVisible();
  });

  it('shows the collapsed composer as an accent button with a "+" circle', async () => {
    // Arrange
    listPosts.mockResolvedValue({ posts: [post(1)], nextCursor: null });

    // Act
    renderFeed();

    // Assert (share-button-accent.md §7)
    const pill = await screen.findByRole('button', { name: 'Share a song or album' });
    expect(pill).toHaveClass('bg-accent', 'text-on-accent', 'min-h-12');
    expect(pill).not.toHaveClass('bg-surface');
    const plus = within(pill).getByTestId('share-pill-plus');
    expect(plus).toHaveAttribute('aria-hidden', 'true');
    expect(plus).toHaveClass('bg-on-accent', 'text-accent');
  });

  it("renders posts with the viewer's own service", async () => {
    // Arrange
    listPosts.mockResolvedValue({ posts: [post(1)], nextCursor: null });

    // Act
    renderFeed();

    // Assert
    expect(await screen.findByRole('link', { name: 'Open in Deezer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('loads more with the cursor and appends', async () => {
    // Arrange
    listPosts
      .mockResolvedValueOnce({ posts: [post(1)], nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: [post(2)], nextCursor: null });
    renderFeed();

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    // Assert
    await vi.waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 2']));
    expect(listPosts).toHaveBeenLastCalledWith(ID, 'c1');
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('offers Try again when Load more fails', async () => {
    // Arrange
    listPosts
      .mockResolvedValueOnce({ posts: [post(1)], nextCursor: 'c1' })
      .mockRejectedValueOnce(networkError());
    renderFeed();

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    // Assert
    expect(await screen.findByText("Couldn't load more posts.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows a load error with Try again, and the composer stays usable', async () => {
    // Arrange
    listPosts
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce({ posts: [post(1)], nextCursor: null });
    renderFeed();

    // Act
    expect(await screen.findByText("Couldn't load posts.")).toBeInTheDocument();
    expect(screen.getByLabelText('Share a song or album')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // Assert
    expect(await screen.findByText('Song 1')).toBeInTheDocument();
  });

  it('reports a 404 as lost access', async () => {
    // Arrange
    listPosts.mockRejectedValue(httpError(404, 'Community not found.'));

    // Act
    const { onGone } = renderFeed();

    // Assert
    await vi.waitFor(() => expect(onGone).toHaveBeenCalled());
  });

  it('prepends your new post, even when Load more finished during the wait', async () => {
    // Arrange: page 2 arrives while the post is still converting.
    listPosts
      .mockResolvedValueOnce({ posts: [post(1)], nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: [post(2)], nextCursor: null });
    let finishPost: (value: unknown) => void = () => undefined;
    createPost.mockReturnValue(new Promise((resolve) => (finishPost = resolve)));
    renderFeed();
    await openComposer();
    await userEvent.type(screen.getByLabelText('Share a song or album'), TRACK);
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await vi.waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 2']));
    finishPost(makePost({ id: 'new', title: 'New song', isMine: true }));

    // Assert: nothing lost
    await vi.waitFor(() => expect(titles()).toEqual(['New song', 'Song 1', 'Song 2']));
  });

  it('replaces a retried post in place', async () => {
    // Arrange
    const pending = makePendingPost({ id: 'p', isMine: true });
    listPosts.mockResolvedValue({ posts: [pending], nextCursor: null });
    retryConversion.mockResolvedValue(makePost({ id: 'p', title: 'Song 9', isMine: true }));
    renderFeed();

    // Act
    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again to convert this link' }),
    );

    // Assert
    expect(await screen.findByText('Song 9')).toBeInTheDocument();
    expect(screen.queryByText(PENDING_NOTICE)).not.toBeInTheDocument();
  });

  it('reloads the feed when a retry finds the post changed', async () => {
    // Arrange
    listPosts
      .mockResolvedValueOnce({
        posts: [makePendingPost({ id: 'p', isMine: true })],
        nextCursor: null,
      })
      .mockResolvedValueOnce({ posts: [post(3)], nextCursor: null });
    retryConversion.mockRejectedValue(httpError(409, 'This post already has its links.'));
    renderFeed();

    // Act
    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again to convert this link' }),
    );

    // Assert
    expect(await screen.findByText('Song 3')).toBeInTheDocument();
  });

  it('shows the offline banner and disables posting, while the feed stays readable', async () => {
    // Arrange
    setOnline(false);
    listPosts.mockResolvedValue({ posts: [post(1)], nextCursor: null });

    // Act
    renderFeed();

    // Assert
    expect(await screen.findByText('Song 1')).toBeInTheDocument();
    await openComposer();
    expect(screen.getByText("You're offline. Connect to post.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
  });

  it('removes a deleted post from a Load more page and from your own new posts', async () => {
    // Arrange
    const deletable = (n: number) =>
      makePost({ id: `post-${n}`, title: `Song ${n}`, canDelete: true });
    listPosts
      .mockResolvedValueOnce({ posts: [deletable(1)], nextCursor: 'c1' })
      .mockResolvedValueOnce({ posts: [deletable(2)], nextCursor: null });
    createPost.mockResolvedValue(
      makePost({ id: 'new', title: 'New song', isMine: true, canDelete: true }),
    );
    deletePost.mockResolvedValue(undefined);
    renderFeed();
    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await openComposer();
    await userEvent.type(screen.getByLabelText('Share a song or album'), TRACK);
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    await vi.waitFor(() => expect(titles()).toEqual(['New song', 'Song 1', 'Song 2']));

    // Act: delete Song 2 (loaded by Load more), then the new post.
    for (const title of ['Song 2', 'New song']) {
      const card = screen.getByText(title).closest('article')!;
      await userEvent.click(within(card).getByRole('button', { name: 'Post options' }));
      await userEvent.click(within(card).getByRole('button', { name: 'Delete post' }));
      await userEvent.click(
        within(screen.getByRole('dialog', { name: 'Delete post' })).getByRole('button', {
          name: 'Delete',
        }),
      );
      await vi.waitFor(() => expect(screen.queryByText(title)).not.toBeInTheDocument());
    }

    // Assert
    expect(titles()).toEqual(['Song 1']);
  });

  it('keeps a saved bookmark when a Load more lands while the save is in flight', async () => {
    // Arrange
    let finishSave!: () => void;
    let finishMore!: (page: { posts: ReturnType<typeof post>[]; nextCursor: null }) => void;
    saveBookmark.mockReturnValue(new Promise<void>((resolve) => (finishSave = resolve)));
    listPosts
      .mockResolvedValueOnce({ posts: [post(1)], nextCursor: 'c1' })
      .mockReturnValueOnce(new Promise((resolve) => (finishMore = resolve)));
    renderFeed();
    await userEvent.click(await screen.findByRole('button', { name: 'Save to Listen Later' }));
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    // Act: Load more lands first, then the save.
    finishMore({ posts: [post(2)], nextCursor: null });
    await vi.waitFor(() => expect(titles()).toEqual(['Song 1', 'Song 2']));
    finishSave();
    await vi.waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Added to Listen Later'));

    // Assert: the saved state now comes from the feed, not the in-flight request.
    const [first, second] = screen.getAllByRole('button', { name: /Listen Later/ });
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(second).toHaveAttribute('aria-pressed', 'false');
    expect(titles()).toEqual(['Song 1', 'Song 2']);
  });
});

/** The save tip — docs/features/onboarding-tutorial.md §5.2. */
describe('CommunityFeed — the save tip', () => {
  const TIP = /Save a song to listen later/;

  function withTutorial(tutorial = { walkthrough: false, saveTip: true, listTip: true }) {
    markTutorialSeen.mockResolvedValue({});
    useAuthStore.getState().setSession(makeSession({ tutorial }));
  }

  it('sits above the first post with a bookmark, skipping your own and rated ones', async () => {
    // Arrange
    withTutorial();
    listPosts.mockResolvedValue({
      posts: [
        makePost({ id: 'mine', title: 'Song 1', isMine: true }),
        makePost({ id: 'rated', title: 'Song 2', myScore: 7 }),
        makePost({ id: 'open', title: 'Song 3' }),
      ],
      nextCursor: null,
    });

    // Act
    renderFeed();

    // Assert
    const tip = await screen.findByRole('note');
    expect(tip).toHaveTextContent(TIP);
    const second = screen.getByText('Song 2').closest('article')!;
    const third = screen.getByText('Song 3').closest('article')!;
    expect(tip.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(tip.compareDocumentPosition(third) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Got it dismisses it and tells the server', async () => {
    // Arrange
    withTutorial();
    listPosts.mockResolvedValue({ posts: [post(1)], nextCursor: null });
    renderFeed();

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));

    // Assert
    expect(screen.queryByText(TIP)).not.toBeInTheDocument();
    expect(markTutorialSeen).toHaveBeenCalledWith('saveTip');
  });

  it('saving a post counts as seen', async () => {
    // Arrange
    withTutorial();
    saveBookmark.mockResolvedValue(undefined);
    listPosts.mockResolvedValue({ posts: [post(1)], nextCursor: null });
    renderFeed();

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Save to Listen Later' }));

    // Assert
    await vi.waitFor(() => expect(markTutorialSeen).toHaveBeenCalledWith('saveTip'));
    expect(screen.queryByText(TIP)).not.toBeInTheDocument();
  });

  it.each([
    ['already seen', { walkthrough: false, saveTip: false, listTip: true }, [post(1)]],
    [
      'the walkthrough is still open',
      { walkthrough: true, saveTip: true, listTip: true },
      [post(1)],
    ],
    [
      'every post is your own',
      { walkthrough: false, saveTip: true, listTip: true },
      [makePost({ title: 'Song 1', isMine: true })],
    ],
  ])('is not shown when %s', async (_label, tutorial, posts) => {
    // Arrange
    withTutorial(tutorial);
    listPosts.mockResolvedValue({ posts, nextCursor: null });

    // Act
    renderFeed();

    // Assert
    await screen.findByText('Song 1');
    expect(screen.queryByText(TIP)).not.toBeInTheDocument();
  });
});

describe('CommunityFeed with the client cache (client-cache.md §5.1)', () => {
  const OTHER = '6c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

  it('shows a cached first page at once, with no skeleton', () => {
    // Arrange
    setCached(cacheKeys.feed(ID), { posts: [post(1)], nextCursor: null }, true, cacheSequence());
    listPosts.mockReturnValue(new Promise(() => {}));

    // Act
    renderFeed();

    // Assert
    expect(titles()).toEqual(['Song 1']);
    expect(screen.queryByRole('status', { name: 'Loading posts' })).not.toBeInTheDocument();
  });

  it("another community never shows this community's cached feed", () => {
    // Arrange
    setCached(cacheKeys.feed(ID), { posts: [post(1)], nextCursor: null }, true, cacheSequence());
    listPosts.mockReturnValue(new Promise(() => {}));

    // Act
    render(
      <MemoryRouter>
        <CommunityFeed communityId={OTHER} onGone={vi.fn()} />
      </MemoryRouter>,
    );

    // Assert
    expect(titles()).toEqual([]);
    expect(screen.getByRole('status', { name: 'Loading posts' })).toBeInTheDocument();
    expect(listPosts).toHaveBeenCalledWith(OTHER);
  });
});
