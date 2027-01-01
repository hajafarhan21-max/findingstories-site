import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import sharp from 'sharp';
import {PROJECT_MEDIA} from '../platform/project-media.js';
import {PUBLISHED_PROJECTS} from '../platform/catalog.js';

export const RESPONSIVE_WIDTHS=Object.freeze([480,960,1280,1600]);

const leadImage=assets=>assets.find(item=>item.kind==='hero')??assets.find(item=>['exterior','amenity','lifestyle','interior'].includes(item.kind));

/** Builds read only the approved copies in this repository, so a developer's server can never break a deployment. */
export async function materializeProjectMedia(root=process.cwd(),registry=PROJECT_MEDIA){
  for(const assets of Object.values(registry))for(const asset of assets){
    if(!asset.localSource)throw new Error(`No stored copy for ${asset.id}; add the approved image to assets-source/project-media.`);
    const source=Buffer.from((await readFile(`${root}/${asset.localSource}`,'utf8')).replace(/\s/g,''),'base64');
    const digest=createHash('sha256').update(source).digest('hex');
    if(digest!==asset.sha256)throw new Error(`Integrity mismatch for ${asset.id}; refusing changed media.`);
    const widths=[...new Set([...RESPONSIVE_WIDTHS.filter(width=>width<=asset.width),asset.width])].sort((a,b)=>a-b);
    for(const width of widths){
      const output=`${root}/public${asset.path}-${width}.webp`;
      await mkdir(dirname(output),{recursive:true});
      await writeFile(output,await sharp(source).rotate().resize({width,withoutEnlargement:true}).webp({quality:82,effort:5}).toBuffer());
    }
    // WhatsApp and social previews need a 1200 x 630 JPEG of each project's lead image.
    if(asset===leadImage(assets))await writeFile(`${root}/public${asset.path}-share.jpg`,await sharp(source).rotate().resize({width:1200,height:630,fit:'cover'}).jpeg({quality:80}).toBuffer());
  }
}

/** A project without governed media keeps one full-size image; cards get light copies and leave the original as it is. */
export async function materializeCardImages(root=process.cwd(),projects=PUBLISHED_PROJECTS){
  for(const project of projects.filter(item=>item.image&&!PROJECT_MEDIA[item.slug]?.length)){
    const source=await readFile(`${root}/public${project.image}`);
    for(const width of [480,960]){
      const output=`${root}/public/assets/projects/${project.slug}/card-${width}.webp`;
      await mkdir(dirname(output),{recursive:true});
      await writeFile(output,await sharp(source).resize({width,withoutEnlargement:true}).webp({quality:80,effort:5}).toBuffer());
    }
  }
}

if(process.argv[1]&&import.meta.url===new URL(process.argv[1],`file://${process.cwd()}/`).href){
  await materializeProjectMedia();
  await materializeCardImages();
  console.log(`Materialized governed media for ${Object.keys(PROJECT_MEDIA).length} projects.`);
}
