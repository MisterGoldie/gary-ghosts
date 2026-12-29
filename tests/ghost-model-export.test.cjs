require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { exportGhost } = require("../src/lib/characters/export-ghost.ts");
const { ghosts } = require("../src/data/v2-rarity.json");

test("the download button signs only when required and saves only a complete GLB",async () => {
  const ts = require("typescript");
  const vm = require("node:vm");
  const fs = require("node:fs");
  const source = ts.transpileModule(fs.readFileSync("src/components/GhostModelDownload.tsx","utf8"), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const address = "0x1111111111111111111111111111111111111111";
  for (const statuses of [[401,200],[200],[403],[503],[206]]) {
    const responses = [...statuses], saved = [], signed = [];
    const jsx = (type,props) => ({type,props});
    const imports = {
      "react/jsx-runtime":{jsx,jsxs:jsx},
      react:{
        useState:value=>[value,()=>{}],useEffect:()=>{},
        useRef:value=>({current:value}),
      },
      wagmi:{useSignMessage:()=>({mutateAsync:async ({account})=>signed.push(account)})},
      "@/lib/verify-wallet":{verifyWallet:async (wallet,sign)=>{assert.equal(wallet,address);await sign("test");}},
    };
    const exports = {};
    vm.runInNewContext(source,{
      require:name=>imports[name], exports, AbortController,
      URL:{createObjectURL:()=>"blob:download"},
      document:{createElement:()=>({click(){saved.push(this.download);},remove(){}})},
      fetch:async (path,options)=>{
        assert.equal(path,"/api/v2-ghosts/model?tokenId=415");
        assert.equal(options.headers["X-Wallet-Address"],address);
        const status = responses.shift();
        const header = Buffer.alloc(12);
        header.write("glTF");
        header.writeUInt32LE(status===206 ? 1024 : 12,8);
        return new Response(header,{status,headers:{"Content-Type":"model/gltf-binary"}});
      },
    });
    const tree = exports.GhostModelDownload({address,tokenId:415});
    tree.props.ref.current = {append(){}};
    await tree.props.children[0].props.onClick();
    assert.equal(responses.length,0);
    assert.deepEqual(signed,statuses[0]===401 ? [address] : []);
    assert.deepEqual(saved,statuses.includes(200) ? ["Gary-Ghosts-V2-415.glb"] : []);
  }
});

test("the V2 export catalog covers #1 through #750 without a fallback ghost",async () => {
  assert.deepEqual(ghosts.map(g=>g.id).sort((a,b)=>a-b),Array.from({length:750},(_,i)=>i+1));
  await assert.rejects(exportGhost(0),/Unknown/);
  await assert.rejects(exportGhost(751),/Unknown/);
});

test("the exported model embeds the face, outfit, guitar and pet with valid geometry",async () => {
  const bytes = await exportGhost(415);
  assert.equal(bytes.toString("ascii",0,4),"glTF");
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const jsonSize = bytes.readUInt32LE(12);
  const glb = JSON.parse(bytes.subarray(20,20+jsonSize));
  const binary = bytes.subarray(28+jsonSize);
  assert.equal(glb.buffers[0].byteLength,binary.length);
  assert.equal(glb.buffers[0].uri,undefined);
  assert.equal(glb.nodes[glb.scenes[0].nodes[0]].name,"Gary Ghost #415");
  assert.ok(glb.nodes.some(n=>n.name==="Pet Ghost"));
  for (const name of ["Face","orange-patch.webp","guitar.webp","guitar-back.webp","Boots"]) {
    const image = glb.images.findIndex(i=>i.name===name);
    assert.ok(image>=0,name);
    const texture = glb.textures.findIndex(t=>t.source===image);
    assert.ok(glb.meshes.some(mesh=>mesh.primitives.some(p=>
      p.attributes.TEXCOORD_0!==undefined && glb.materials[p.material].pbrMetallicRoughness.baseColorTexture?.index===texture)));
  }
  for (const image of glb.images) {
    assert.equal(image.uri,undefined);
    const {byteOffset,byteLength} = glb.bufferViews[image.bufferView];
    const info = await sharp(binary.subarray(byteOffset,byteOffset+byteLength)).metadata();
    assert.equal(info.format,"png");
  }
  for (const mesh of glb.meshes) for (const p of mesh.primitives) {
    const count = glb.accessors[p.attributes.POSITION].count;
    assert.ok(count>0);
    for (const id of Object.values(p.attributes)) assert.equal(glb.accessors[id].count,count);
    if (p.indices!==undefined) assert.equal(glb.accessors[p.indices].count%3,0);
  }
});
