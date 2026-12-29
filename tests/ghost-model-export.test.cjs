require("./load-typescript.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { exportGhost } = require("../src/lib/characters/export-ghost.ts");
const { ghosts } = require("../src/data/v2-rarity.json");

function downloadHarness() {
  const ts = require("typescript");
  const vm = require("node:vm");
  const fs = require("node:fs");
  const source = ts.transpileModule(fs.readFileSync("src/components/GhostModelDownload.tsx","utf8"), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const address = "0x1111111111111111111111111111111111111111";
  return async (statuses,navigator) => {
    const responses = [...statuses], saved = [], signed = [], methods = [], state = [];
    let index = 0;
    const jsx = (type,props) => ({type,props});
    const imports = {
      "react/jsx-runtime":{jsx,jsxs:jsx},
      react:{
        useState:value=>{
          const key = index++;
          return [state[key] ?? value,next=>{state[key]=next;}];
        },useEffect:()=>{},
        useRef:value=>({current:value}),
      },
      wagmi:{useSignMessage:()=>({mutateAsync:async ({account})=>signed.push(account)})},
      "@/lib/verify-wallet":{verifyWallet:async (wallet,sign)=>{assert.equal(wallet,address);await sign("test");}},
    };
    const exports = {};
    vm.runInNewContext(source,{
      require:name=>imports[name], exports, AbortController, navigator, File, URLSearchParams,
      URL:{createObjectURL:()=>"blob:download"},
      document:{createElement:()=>({click(){saved.push(this.download);},remove(){}})},
      fetch:async (path,options)=>{
        methods.push(options.method);
        assert.equal(path,"/api/v2-ghosts/model?tokenId=415");
        assert.equal(options.headers["X-Wallet-Address"],address);
        const status = responses.shift();
        if (options.method==="HEAD") return new Response(null,{status});
        const header = Buffer.alloc(12);
        header.write("glTF");
        header.writeUInt32LE(2,4);
        header.writeUInt32LE(status===206 ? 1024 : 12,8);
        if (options.method==="POST") {
          assert.equal(options.body.get("address"),address);
          const archive = require("fflate").zipSync({"Gary-Ghosts-V2-415.glb":header});
          return new Response(archive,{status,headers:{"Content-Type":"application/zip"}});
        }
        return new Response(header,{status,headers:{"Content-Type":"model/gltf-binary"}});
      },
    });
    function control() {
      index = 0;
      const tree = exports.GhostModelDownload({address,tokenId:415});
      tree.props.ref.current = {append(){}};
      return tree.props.children[0];
    }
    await control().props.onClick();
    assert.equal(responses.length,0);
    assert.deepEqual(signed,statuses[0]===401 ? [address] : []);
    return {control,saved,methods};
  };
}

test("the download button signs only when required and saves only a complete GLB",async () => {
  const prepare = downloadHarness();
  for (const statuses of [[401,200],[200],[403],[503],[206]]) {
    const {saved} = await prepare(statuses);
    assert.deepEqual(saved,statuses.includes(200) ? ["Gary-Ghosts-V2-415.glb"] : []);
  }
});

test("mobile waits for a second tap to share a named file and never opens a blob link",async () => {
  const prepare = downloadHarness();
  for (const extension of ["glb","zip"]) {
    const shared = [];
    const nav = {
      userAgent:"iPhone",canShare:({files})=>files[0].name.endsWith("."+extension),
      share:async ({files})=>shared.push(...files),
    };
    const {control,saved,methods} = await prepare([401,200],nav);
    assert.deepEqual(methods,extension==="glb" ? ["GET","GET"] : ["POST","POST"]);
    assert.equal(shared.length,0);
    await control().props.onClick();
    assert.equal(shared[0].name,"Gary-Ghosts-V2-415."+extension);
    assert.equal(shared[0].type,extension==="glb" ? "model/gltf-binary" : "application/zip");
    nav.share=async()=>{throw new DOMException("Cancelled","AbortError");};
    await control().props.onClick();
    assert.equal(control().type,"button");
    nav.share=async()=>{throw new Error("sharing unavailable");};
    await control().props.onClick();
    assert.equal(control().type,"form");
    assert.deepEqual(saved,[]);
  }
});

test("embedded browsers without file sharing get a same-origin ZIP form only after verification",async () => {
  const prepare = downloadHarness();
  const nav = {maxTouchPoints:5};
  const {control,saved,methods} = await prepare([401,200],nav);
  assert.deepEqual(methods,["HEAD","HEAD"]);
  assert.deepEqual(saved,[]);
  assert.equal(control().type,"form");
  assert.equal(control().props.method,"post");
  assert.equal(control().props.action,"/api/v2-ghosts/model?tokenId=415");
  const denied = await prepare([403],nav);
  assert.equal(denied.control().type,"button");
  assert.deepEqual(denied.saved,[]);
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
