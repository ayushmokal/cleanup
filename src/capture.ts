import { CameraType, launchCameraAsync } from 'expo-image-picker';
import { Accuracy, getCurrentPositionAsync, requestForegroundPermissionsAsync } from 'expo-location';

import { PlainError } from './useAction';

const MAX_EDGE = 1600;

/**
 * Opens the camera, or a file picker on a computer. Resolves to null if the person backs out.
 * Call it straight from a tap: phone browsers block the camera if anything is awaited first.
 */
export async function takePhoto(): Promise<string | null> {
  const result = await launchCameraAsync({ mediaTypes: ['images'], cameraType: CameraType.back });
  if (result.canceled) return null;
  return shrink(result.assets[0].uri).catch(() => {
    throw new PlainError('That photo didn’t open. Try another one.');
  });
}

/**
 * Returns a smaller JPEG. Redrawing the photo also drops the camera's hidden data, including where it
 * was taken. It draws straight to the small size because Safari limits how big a canvas can be.
 */
// ponytail: browser only, use expo-image-manipulator when the phone apps start
async function shrink(uri: string): Promise<string> {
  const image = new Image();
  image.src = uri;
  await image.decode();
  const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7));
  URL.revokeObjectURL(uri);
  if (!blob) throw new Error('The browser could not save the photo');
  return URL.createObjectURL(blob);
}

/** Past this many metres the pin could be in the wrong hexagon. */
const ROUGH = 200;

type Place = { at: [lng: number, lat: number]; rough: boolean };

/** Where the person is, or null if they said no or it takes too long. */
export async function findMe(): Promise<Place | null> {
  const locate = async (): Promise<Place | null> => {
    if (!(await requestForegroundPermissionsAsync()).granted) return null;
    const { coords } = await getCurrentPositionAsync({ accuracy: Accuracy.High });
    return { at: [coords.longitude, coords.latitude], rough: (coords.accuracy ?? Infinity) > ROUGH };
  };
  const giveUp = new Promise<null>((resolve) => setTimeout(resolve, 15_000, null));
  return Promise.race([locate().catch(() => null), giveUp]);
}
