require('./load-typescript.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {encodeEventTopics,parseAbi,zeroAddress}=require('viem');
const {createMintRequest,assertExactOgCode,confirmedMintToken,OG_MAINNET_ADDRESS,OG_MINT_PRICE}=require('../src/lib/mint-target.ts');
const account='0x0000000000000000000000000000000000001234';
const other='0x0000000000000000000000000000000000005678';
const eventAbi=parseAbi(['event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)']);
const event=(overrides={})=>({address:OG_MAINNET_ADDRESS,data:'0x',topics:encodeEventTopics({abi:eventAbi,eventName:'Transfer',args:{from:zeroAddress,to:account,tokenId:42n}}),...overrides});
const receipt=(overrides={})=>({status:'success',chainId:1,to:OG_MAINNET_ADDRESS,from:account,logs:[event()],...overrides});

test('live request pins the real OG contract, mainnet, GhostMint, signer and exact price',()=>{
 const request=createMintRequest(account,OG_MINT_PRICE);
 assert.equal(request.address,OG_MAINNET_ADDRESS);assert.equal(request.chainId,1);assert.equal(request.functionName,'GhostMint');assert.equal(request.value,50000000000000000n);assert.equal(request.account,account);
});
test('zero, underpayment and overpayment are rejected',()=>{
 for(const value of [0n,OG_MINT_PRICE-1n,OG_MINT_PRICE+1n])assert.throws(()=>createMintRequest(account,value));
});
test('zero or invalid signer is rejected',()=>{
 for(const value of [zeroAddress,'not-an-address'])assert.throws(()=>createMintRequest(value,OG_MINT_PRICE));
});
test('empty or different contract code blocks minting',()=>{
 for(const code of [undefined,'0x','0x60006000'])assert.throws(()=>assertExactOgCode(code));
});
test('a successful mint requires its NFT Transfer event',()=>{
 assert.equal(confirmedMintToken(receipt(),account),42n);assert.equal(confirmedMintToken(receipt({logs:[]}),account),undefined);
});
test('reverted or wrong-network transactions cannot show success',()=>{
 for(const overrides of [{status:'reverted'},{chainId:11155111}])assert.equal(confirmedMintToken(receipt(overrides),account),undefined);
});
test('unrelated contract logs and ordinary NFT transfers cannot confirm a mint',()=>{
 assert.equal(confirmedMintToken(receipt({logs:[event({address:other})]}),account),undefined);
 const topics=encodeEventTopics({abi:eventAbi,eventName:'Transfer',args:{from:other,to:account,tokenId:42n}});assert.equal(confirmedMintToken(receipt({logs:[event({topics})]}),account),undefined);
});
test('a mint to a different recipient cannot show success',()=>{
 const topics=encodeEventTopics({abi:eventAbi,eventName:'Transfer',args:{from:zeroAddress,to:other,tokenId:42n}});assert.equal(confirmedMintToken(receipt({logs:[event({topics})]}),account),undefined);
});
test('malformed or duplicate mint events cannot show success',()=>{
 assert.equal(confirmedMintToken(receipt({logs:[event(),event()]}),account),undefined);assert.equal(confirmedMintToken(receipt({logs:[event({topics:[],data:'0xbad0'})]}),account),undefined);
});
test('security headers prevent framing, MIME sniffing and base-tag replacement',async()=>{
 const config=require('../next.config.ts').default;const groups=await config.headers();const headers=Object.fromEntries(groups[0].headers.map(h=>[h.key,h.value]));
 const {middleware}=require('../src/middleware.ts');const {NextRequest}=require('next/server');
 const policy=middleware(new NextRequest('https://garyghosts.xyz/mint')).headers.get('Content-Security-Policy');
 assert.equal(headers['X-Frame-Options'],'DENY');assert.equal(headers['X-Content-Type-Options'],'nosniff');assert.match(policy,/frame-ancestors 'none'/);assert.match(policy,/base-uri 'self'/);
});

test('smart-wallet entry points can confirm the matching NFT mint event',()=>{
 assert.equal(confirmedMintToken(receipt({from:other,to:other}),account),42n);
});

// Exercise the transport configured for the actual mint UI without starting wallets.
function mintReadClient() {
 const fs=require('node:fs');
 const vm=require('node:vm');
 const ts=require('typescript');
 const viem=require('viem');
 const {mainnet}=require('viem/chains');
 const exports={};
 const source=ts.transpileModule(fs.readFileSync(require.resolve('../src/lib/wagmi.ts'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
 }).outputText;
 vm.runInNewContext(source,{exports,require(name){
  if(name==='wagmi')return{createConfig:config=>config,http:viem.http};
  if(name==='viem')return viem;
  if(name==='wagmi/chains')return{mainnet};
  if(name==='wagmi/connectors/injected')return{injected:()=>({})};
  if(name==='wagmi/connectors/coinbaseWallet')return{coinbaseWallet:()=>({})};
  throw new Error('Unexpected import: '+name);
 }});
 return viem.createPublicClient({chain:mainnet,transport:exports.wagmiConfig.transports[mainnet.id]});
}

async function withMockRpc(reply,run) {
 const originalFetch=globalThis.fetch;
 const calls=[];
 globalThis.fetch=async(input,options)=>{
  const url=typeof input==='string'?input:input.url;
  const body=JSON.parse(options.body);
  assert.equal(body.method,'eth_call');
  assert.equal(body.params[0].to.toLowerCase(),OG_MAINNET_ADDRESS);
  calls.push(url);
  return reply(body,calls);
 };
 try {await run(mintReadClient(),calls);} finally {globalThis.fetch=originalFetch;}
}

const priceRead={address:OG_MAINNET_ADDRESS,abi:require('../src/lib/abi.ts').mintAbi,functionName:'GHOST_PRICE'};
const priceResponse=body=>Response.json({jsonrpc:'2.0',id:body.id,result:require('viem').toHex(OG_MINT_PRICE,{size:32})});

test('mint price reads use the primary RPC without requesting the backup when healthy',async()=>{
 await withMockRpc(priceResponse,async(client,calls)=>{
  assert.equal(await client.readContract(priceRead),OG_MINT_PRICE);
  assert.equal(calls.length,1);
 });
});

test('a failed primary RPC still loads the mint price from an independent backup',async()=>{
 await withMockRpc((body,calls)=>calls.length===1?new Response('Bad gateway',{status:502}):priceResponse(body),async(client,calls)=>{
  assert.equal(await client.readContract(priceRead),OG_MINT_PRICE);
  assert.equal(calls.length,2);
  assert.equal(new Set(calls).size,2);
 });
});

test('when every RPC fails the price read rejects rather than supplying an unverified price',async()=>{
 await withMockRpc(()=>new Response('Bad gateway',{status:502}),async(client,calls)=>{
  await assert.rejects(client.readContract(priceRead));
  assert.equal(calls.length,2);
 });
});
