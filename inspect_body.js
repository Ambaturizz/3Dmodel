import fs from 'fs';

try {
  const buffer = fs.readFileSync('./public/body_part.glb');

  let jsonChunk = null;
  let offset = 12;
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
    console.log('--- Nodes ---');
    if (jsonChunk.nodes) {
      jsonChunk.nodes.forEach((node, i) => console.log(`Node ${i}: ${node.name}`));
    }
    console.log('\n--- Meshes ---');
    if (jsonChunk.meshes) {
      jsonChunk.meshes.forEach((mesh, i) => console.log(`Mesh ${i}: ${mesh.name}`));
    }
  } else {
    console.log('Could not parse GLB JSON.');
  }
} catch (e) {
  console.log('File not found or error:', e.message);
}
