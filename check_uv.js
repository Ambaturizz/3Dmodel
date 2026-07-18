import fs from 'fs';

// simple GLB parser to check if there are TEXCOORD_0 attributes
const buffer = fs.readFileSync('./public/human_body.glb');

// Find JSON chunk
let jsonChunk = null;
let offset = 12; // skip GLB header
while (offset < buffer.length) {
  const chunkLength = buffer.readUInt32LE(offset);
  const chunkType = buffer.readUInt32LE(offset + 4);
  if (chunkType === 0x4E4F534A) { // 'JSON'
    const chunkData = buffer.slice(offset + 8, offset + 8 + chunkLength);
    jsonChunk = JSON.parse(chunkData.toString('utf8'));
    break;
  }
  offset += 8 + chunkLength;
}

if (jsonChunk) {
  let hasUVs = false;
  if (jsonChunk.meshes) {
    jsonChunk.meshes.forEach(mesh => {
      mesh.primitives.forEach(prim => {
        if (prim.attributes && prim.attributes.TEXCOORD_0 !== undefined) {
          hasUVs = true;
        }
      });
    });
  }
  console.log('Has UVs:', hasUVs);
  console.log('Meshes count:', jsonChunk.meshes ? jsonChunk.meshes.length : 0);
} else {
  console.log('Failed to parse JSON');
}
