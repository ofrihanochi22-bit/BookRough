import { afterEach, describe, expect, it, vi } from 'vitest';

import { AvatarImageError, isUploadedAvatar, MAX_PICKED_BYTES, prepareAvatar } from './avatarImage';

/**
 * The browser half of an upload — docs/features/avatar-upload.md §5.1. jsdom has
 * no canvas or image decoder, so the pixels themselves are proven live in Chrome
 * and by the server's own re-encode. These tests stub the decoder and the canvas
 * to cover the decisions: the crop, the size, and WebP versus JPEG.
 */
describe('isUploadedAvatar', () => {
  it('recognises only the server upload URL, not a Google photo or nothing', () => {
    // Act & Assert
    expect(isUploadedAvatar('/api/users/0b7f6c2e-9d4a-4c1e-8a35-5f2d9e1b7c40/avatar?v=12')).toBe(
      true,
    );
    expect(isUploadedAvatar('https://lh3.googleusercontent.com/a/x')).toBe(false);
    expect(isUploadedAvatar('/api/users/not-an-id/avatar?v=1')).toBe(false);
    expect(isUploadedAvatar(null)).toBe(false);
  });
});

describe('prepareAvatar', () => {
  it('refuses a file over 10 MB before reading it', async () => {
    // Arrange
    const huge = new File([new Uint8Array(MAX_PICKED_BYTES + 1)], 'big.jpg', {
      type: 'image/jpeg',
    });

    // Act
    const error = await prepareAvatar(huge).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(AvatarImageError);
    expect(error).toMatchObject({ message: 'That image is too large.' });
  });

  it('says the file is not supported when the browser cannot decode it', async () => {
    // Arrange: jsdom cannot decode images, exactly like a corrupt file in a browser.
    const file = new File(['not an image'], 'x.png', { type: 'image/png' });

    // Act
    const error = await prepareAvatar(file).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(AvatarImageError);
    expect(error).toMatchObject({
      message: "That file isn't a supported image. Use a JPEG, PNG or WebP.",
    });
  });
});

describe('prepareAvatar, drawing', () => {
  const file = () => new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' });

  /** A decoded image of the given size, and a canvas that answers toBlob per type. */
  function stubBrowser(
    width: number,
    height: number,
    blobFor: (type: string) => Blob | null,
    context: object | null = { drawImage: vi.fn() },
  ) {
    const bitmap = { width, height, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(context as CanvasRenderingContext2D | null);
    vi.spyOn(canvas, 'toBlob').mockImplementation((done, type) => done(blobFor(type ?? '')));
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) =>
      tag === 'canvas' ? canvas : create(tag),
    );
    return { bitmap, canvas, context };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('centre-crops a wide photo to a square no larger than 512, as WebP', async () => {
    // Arrange
    const webp = new Blob(['w'], { type: 'image/webp' });
    const { bitmap, canvas, context } = stubBrowser(1200, 800, () => webp);

    // Act
    const result = await prepareAvatar(file());

    // Assert
    expect(result).toBe(webp);
    expect(canvas.width).toBe(512);
    expect(canvas.height).toBe(512);
    expect((context as { drawImage: ReturnType<typeof vi.fn> }).drawImage).toHaveBeenCalledWith(
      bitmap,
      200,
      0,
      800,
      800,
      0,
      0,
      512,
      512,
    );
    expect(bitmap.close).toHaveBeenCalled();
  });

  it('keeps a small photo at its own size rather than enlarging it', async () => {
    // Arrange
    const { canvas } = stubBrowser(300, 400, () => new Blob(['w'], { type: 'image/webp' }));

    // Act
    await prepareAvatar(file());

    // Assert
    expect(canvas.width).toBe(300);
  });

  it('falls back to JPEG when the browser answers a WebP request with something else', async () => {
    // Arrange — Safari may hand back a PNG for image/webp.
    const jpeg = new Blob(['j'], { type: 'image/jpeg' });
    stubBrowser(600, 600, (type) =>
      type === 'image/webp' ? new Blob(['p'], { type: 'image/png' }) : jpeg,
    );

    // Act
    const result = await prepareAvatar(file());

    // Assert
    expect(result).toBe(jpeg);
  });

  it('says the file is not supported when no JPEG can be made either', async () => {
    // Arrange
    stubBrowser(600, 600, () => null);

    // Act
    const error = await prepareAvatar(file()).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(AvatarImageError);
  });

  it('says the file is not supported when the canvas has no 2D context', async () => {
    // Arrange
    stubBrowser(600, 600, () => new Blob(['w'], { type: 'image/webp' }), null);

    // Act
    const error = await prepareAvatar(file()).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(AvatarImageError);
  });
});
