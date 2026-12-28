import skaterStraight from './assets/skater_straight.png';
import skaterLeft from './assets/skater_left.png';
import skaterRight from './assets/skater_right.png';
import skaterOllie from './assets/skater_ollie.png';
import skyBg from './assets/sky_bg.webp';
import rampImg from './assets/ramp.png';
import carSilverImg from './assets/car_silver.png';
import carRedImg from './assets/car_red.png';
import roadworkImg from './assets/roadwork.png';
import puddleImg from './assets/puddle.png';
import palmTreeImg from './assets/palm_tree.png';
import utilityPoleImg from './assets/utility_pole.png';
import bushImg from './assets/bush.png';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function loadSkaterSprites() {
  const [
    straight,
    left,
    right,
    ollie,
    sky,
    ramp,
    carSilver,
    carRed,
    roadwork,
    puddle,
    palmTree,
    utilityPole,
    bush
  ] = await Promise.all([
    loadImage(skaterStraight),
    loadImage(skaterLeft),
    loadImage(skaterRight),
    loadImage(skaterOllie),
    loadImage(skyBg),
    loadImage(rampImg),
    loadImage(carSilverImg),
    loadImage(carRedImg),
    loadImage(roadworkImg),
    loadImage(puddleImg),
    loadImage(palmTreeImg),
    loadImage(utilityPoleImg),
    loadImage(bushImg)
  ]);
  return {
    straight,
    left,
    right,
    ollie,
    sky,
    ramp,
    carSilver,
    carRed,
    roadwork,
    puddle,
    palmTree,
    utilityPole,
    bush
  };
}
