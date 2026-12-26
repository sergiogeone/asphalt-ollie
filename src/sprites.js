import skaterStraight from './assets/skater_straight.png';
import skaterLeft from './assets/skater_left.png';
import skaterRight from './assets/skater_right.png';
import skaterOllie from './assets/skater_ollie.png';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function loadSkaterSprites() {
  const [straight, left, right, ollie] = await Promise.all([
    loadImage(skaterStraight),
    loadImage(skaterLeft),
    loadImage(skaterRight),
    loadImage(skaterOllie)
  ]);
  return { straight, left, right, ollie };
}
