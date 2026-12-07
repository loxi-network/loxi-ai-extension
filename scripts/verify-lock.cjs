// Read-only local metadata verification. Never run npm install/reify/fetch.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const crypto=require("node:crypto");
const root=path.resolve(__dirname,"..");
const sourcePath=path.resolve(root,"../../../../../package-lock.json");
const installedPath=path.resolve(root,"../../../../../node_modules/.package-lock.json");
const standalonePath=path.join(root,"package-lock.json");
const hash=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const expectedSource="276f0a0991f4aaccae480520d1d876b7e9a91d4a9cc42f40ef14b8f96929cd5b";
const expectedStandalone="4a3ed4a0df333f7d9749a83a3c14c369c732c581905c99a254f10dcf136c22e6";
assert.equal(hash(sourcePath),expectedSource);
assert.equal(hash(standalonePath),expectedStandalone);
const installedBefore=hash(installedPath);
assert.ok(process.env.NPM_CLI,"use NPM_CLI=\"$(command -v npm)\"");
assert.equal(process.env.npm_config_offline,"true");
const npmRoot=path.resolve(path.dirname(fs.realpathSync(process.env.NPM_CLI)),"..");
const arboristPath=path.join(npmRoot,"node_modules/@npmcli/arborist");
const Arborist=require(arboristPath);
const calcDepFlags=require(path.join(arboristPath,"lib/calc-dep-flags.js"));
const standalone=read(standalonePath),source=read(sourcePath),installed=read(installedPath);
const manifest=read(path.join(root,"package.json"));
(async()=>{
  assert.deepEqual(standalone.packages[""].dependencies,manifest.dependencies);
  assert.deepEqual(standalone.packages[""].devDependencies,manifest.devDependencies);
  const tree=await new Arborist({path:root,offline:true}).loadVirtual();
  const nodes=[...tree.inventory.values()].filter(n=>n!==tree);
  let valid=0;
  for(const n of [tree,...nodes])for(const e of n.edgesOut.values()){
    assert.ok(e.to&&e.valid,"invalid/missing edge "+e.name);valid++;
  }
  calcDepFlags(tree);
  const serialized=tree.meta.toJSON();
  const fields=["version","resolved","integrity","dependencies","optionalDependencies","peerDependencies",
    "peerDependenciesMeta","os","cpu","libc","engines","bin"];
  for(const n of nodes){
    const loc=n.location,p=standalone.packages[loc];
    assert.ok(p&&source.packages[loc]&&installed.packages[loc]);
    for(const field of fields){
      assert.deepEqual(p[field],source.packages[loc][field],loc+" source "+field);
      assert.deepEqual(p[field],installed.packages[loc][field],loc+" installed "+field);
    }
    for(const flag of ["dev","optional","devOptional","peer"]){
      // Arborist marks dev-only nodes devOptional internally. npm v3 emits
      // devOptional only for mixed dev/optional paths, not dev or optional.
      const computed=flag==="devOptional" ? n.devOptional&&!n.dev&&!n.optional : n[flag];
      assert.equal(Boolean(p[flag]),Boolean(computed),loc+" flags "+flag);
      assert.equal(Boolean(p[flag]),Boolean(serialized.packages[loc][flag]),loc+" serialized "+flag);
    }
  }
  assert.equal(nodes.length,5);assert.equal(valid,5);
  assert.equal(Object.keys(standalone.packages).length,6);
  assert.equal(hash(sourcePath),expectedSource);
  assert.equal(hash(standalonePath),expectedStandalone);
  assert.equal(hash(installedPath),installedBefore);
  console.log("Offline lock: 5 package nodes, 5 valid edges, 5 installed metadata matches");
})().catch(error=>{console.error(error.message);process.exitCode=1;});
