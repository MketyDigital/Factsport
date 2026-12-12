import { PhotonImage, SamplingFilter, resize } from '@cf-wasm/photon/edge-light';
import { encodeArtworkMotion,MOTION_WIDTH,MOTION_HEIGHT } from '@/lib/media/artwork-motion.mjs';
import { imageDimensions,validImageSignature } from '@/lib/media/image-inspection';

export function renderArtworkMotion(png:Uint8Array){
 const dimensions=imageDimensions('image/png',png);
 if(png.length>2_500_000||!validImageSignature('image/png',png)||!dimensions||dimensions.width!==1200||dimensions.height!==630)throw Error('invalid_motion_source');
 let original:PhotonImage|null=null,scaled:PhotonImage|null=null;
 try{
  original=PhotonImage.new_from_byteslice(png);
  if(original.get_width()!==1200||original.get_height()!==630)throw Error('invalid_motion_dimensions');
  scaled=resize(original,MOTION_WIDTH,MOTION_HEIGHT,SamplingFilter.Lanczos3);
  const gif=encodeArtworkMotion(new Uint8Array(scaled.get_raw_pixels()));
  if(gif.byteLength>2_000_000)throw Error('motion_output_too_large');
  return gif;
 }finally{
  try{scaled?.free()}catch{}
  try{original?.free()}catch{}
 }
}
