/**
 * Governed, project-isolated media selected from the developers' public project pages.
 * Approved bytes are stored in assets-source/project-media, integrity-pinned by sha256 and materialized
 * by scripts/materialize-project-media.mjs. Builds never contact a developer's server; sourceUrl records provenance.
 * originalSha256 is set where the developer removed the original and the approved full-width copy is stored instead.
 */
const reviewed='2026-09-16';
const media=(projectSlug,id,kind,sourceUrl,sha256,width,height,alt,localSource,originalSha256)=>Object.freeze({
  id:`${projectSlug}-${id}`,projectSlug,kind,sourceUrl,sourceType:'OFFICIAL_DEVELOPER_PROJECT_PAGE',
  originalFilename:decodeURIComponent(new URL(sourceUrl).pathname.split('/').at(-1)),assetType:'IMAGE',mediaRole:kind,
  sha256,width,height,alt,...(localSource?{localSource}:{}),...(originalSha256?{originalSha256}:{}),retrievedAt:reviewed,reviewedAt:reviewed,approvalState:'APPROVED',usageState:'APPROVED',verificationState:'VERIFIED',
  path:`/assets/projects/${projectSlug}/${id}`
});
const brochureMedia=(projectSlug,id,kind,sourceUrl,sourcePage,localSource,sha256,width,height,alt,unitType)=>Object.freeze({
  id:`${projectSlug}-${id}`,projectSlug,kind,sourceUrl,sourcePage,sourceType:'OFFICIAL_DEVELOPER_BROCHURE',
  originalFilename:decodeURIComponent(new URL(sourceUrl).pathname.split('/').at(-1)),localSource,assetType:'IMAGE',mediaRole:kind,
  sha256,width,height,alt,...(unitType?{unitType}:{}),retrievedAt:reviewed,reviewedAt:reviewed,approvalState:'APPROVED',usageState:'APPROVED',verificationState:'VERIFIED',
  path:`/assets/projects/${projectSlug}/${id}`
});

export const PROJECT_MEDIA=Object.freeze({
  'terra-gardens':Object.freeze([
    media('terra-gardens','hero','hero','https://uae-cms.emaar.com/uploads/422604_hero_slide_0_658baa7ad8.jpg','6067cc104b2ad2abaf64a58c8cf21a020631d2436885ab1e0ae27cca8a982336',1620,832,'Landscaped running trail and gardens at Terra Gardens','assets-source/project-media/terra-gardens-hero.webp.base64','c4e56d31d69ffba1e621a350997a52f0b2fa178fbced3a32dcf05e502766c415'),
    media('terra-gardens','amenity-pool','amenity','https://uae-cms.emaar.com/uploads/422565_feature_block_0_fc7e3c0a70.jpg','ab0aa971ead1fd71285a1f4b64363aa6614e7371b2e696362ee3ed267abbf220',1200,655,'Residents’ swimming pool at Terra Gardens','assets-source/project-media/terra-gardens-amenity-pool.webp.base64','9d7a1b241b26268a0bebe608e4cfc56647c531cfd948e2aec10d6b365c2d35d3'),
    media('terra-gardens','exterior','exterior','https://uae-cms.emaar.com/uploads/422580_exterior_1_ea34328743.jpg','2e3a625d92b5b818b542a82b051b9e8aab261410e4e86bcd23941947025a32e1',1024,768,'Terra Gardens residences overlooking a landscaped lawn','assets-source/project-media/terra-gardens-exterior.webp.base64','c7a58e43864250165cfc3db4c30f12cb2e1250ef676dbd8101a298f8c40a01c9'),
    media('terra-gardens','interior','interior','https://uae-cms.emaar.com/uploads/422595_interior_0_45674028a3.jpg','5e6c1727b0264201a8ecb31fcd6dd2e94590b4023388cfc1eb3ebda3cdc58858',1024,768,'Warm neutral bedroom interior at Terra Gardens','assets-source/project-media/terra-gardens-interior.webp.base64','9c9387696b690411fd1ba9a457b1aa101f06ba92ef7044bb7f8318dbdb2e1f21'),
    media('terra-gardens','exterior-2','exterior','https://uae-cms.emaar.com/uploads/422577_exterior_0_81fe11979a.jpg','2949484c41ee6add58b9b5da15272acea8ad6b85a9fb73f107dd64839214f3d1',1024,768,'Terra Gardens exterior arrival','assets-source/project-media/terra-gardens-exterior-2.webp.base64','46702fdbb14bc4911e92ae42d0c09ccdda21fb25d1ce9cb4144f1d6085eda13d'),
    media('terra-gardens','exterior-3','exterior','https://uae-cms.emaar.com/uploads/422583_exterior_2_c01a57b764.jpg','0dfaa1d2fa44d597ed620bfbbe78ef8c66b8b9c278e0c73901f74c77d289d246',1024,768,'Terra Gardens landscaped exterior','assets-source/project-media/terra-gardens-exterior-3.webp.base64','76ab1fcdb3c4a3047d73126da4809a1280d92c5625d87a8f9de4482b2c7a1306'),
    media('terra-gardens','interior-2','interior','https://uae-cms.emaar.com/uploads/422598_interior_1_2305667385.jpg','83e51ee8a37462e7f3b270ab609c116e9141b0c4a0813fb9260e726da3afeeb2',1024,768,'Terra Gardens living room interior','assets-source/project-media/terra-gardens-interior-2.webp.base64','c01745c180439e8fe2857b6a8f44c932d3bc54024726501f990f7dd1d4b21db0'),
    media('terra-gardens','interior-3','interior','https://uae-cms.emaar.com/uploads/422601_interior_2_7580d90964.jpg','5ee76a22f2306f48f7bbd2346d321dd3956b5897c29bf55ae915efd1d93d08d2',1024,768,'Terra Gardens kitchen interior','assets-source/project-media/terra-gardens-interior-3.webp.base64','4cbd04f2e3a6dd0a1a0be7c4144cedb60c99a76ed1127ceff0fe65d42b9cf5ad'),
    media('terra-gardens','amenity-2','amenity','https://uae-cms.emaar.com/uploads/422568_feature_block_1_1b1391c58f.jpg','655c77df8e3f7c7abceb902876e63ce18e2df7b38324102df5d116b7615863af',1200,655,'Terra Gardens outdoor amenity','assets-source/project-media/terra-gardens-amenity-2.webp.base64','f690abe899ac8a7dca52b8d7795b0d3348fbc9619852a75ef7b7fb70e9f7bd2c'),
    media('terra-gardens','lifestyle-1','lifestyle','https://uae-cms.emaar.com/uploads/422571_feature_block_2_89277ee917.jpg','50e4b88346bfc885036f6d750277b927bcb6579ecf33a185b704a999c94339b1',1200,655,'Terra Gardens landscaped lifestyle','assets-source/project-media/terra-gardens-lifestyle-1.webp.base64','b6b1ba9e8c621db497cbb66e27130b54a5de67eed892f31fb2ab9744bd034f9a'),
    media('terra-gardens','lifestyle-2','lifestyle','https://uae-cms.emaar.com/uploads/422607_hero_slide_1_c5cdcc3630.jpg','6e56f1e6508af6085727f0529d610cffa7638ef01da6abac4720273cb3903ade',1620,832,'Terra Gardens community lifestyle','assets-source/project-media/terra-gardens-lifestyle-2.webp.base64','a5b5db62f99b074054e67c0694b5fefaa26a843e64d398558bd5cbf9ef879c5c'),
    media('terra-gardens','lifestyle-3','lifestyle','https://uae-cms.emaar.com/uploads/422610_hero_slide_2_98ec746c8c.jpg','335d524359a786ee89da4b60736d96dfebc9f166e7972d7e332145ff4b480a5a',1620,832,'Terra Gardens garden lifestyle','assets-source/project-media/terra-gardens-lifestyle-3.webp.base64','ae2521632296bc55105eeb5cb23cf0ce39d60426d6ea7ab0f99cff47ac30605e')
  ]),
  'the-serene-sobha-central':Object.freeze([
    // Sobha's remote project-page image bytes changed after review.
    // Fail closed for all remote Serene media until the replacement bytes are independently reviewed and re-pinned.
    brochureMedia('the-serene-sobha-central','location-map','location-map','https://sobharealty.com/sites/default/files/2025-08/SOBHA%20CENTRAL%20-%20THE%20SERENE%20BROCHURE_0.pdf',29,'assets-source/project-media/serene-map.webp.base64','eb79c1d7b138b98dfa1df10205d27130c40b307e97e779e11b621df682ae86a1',1400,990,'Official location plan for Sobha Central'),
    brochureMedia('the-serene-sobha-central','floor-plan-1br','floor-plan','https://sobharealty.com/sites/default/files/2025-08/SOBHA%20CENTRAL%20-%20THE%20SERENE%20BROCHURE_0.pdf',34,'assets-source/project-media/serene-1br.webp.base64','f988a03678847ffdf212e35326c57a9e68fcf25227f586dfb900590bd0ce7f6f',834,1179,'Official one-bedroom floor plan at The Serene','1'),
    brochureMedia('the-serene-sobha-central','floor-plan-2br','floor-plan','https://sobharealty.com/sites/default/files/2025-08/SOBHA%20CENTRAL%20-%20THE%20SERENE%20BROCHURE_0.pdf',61,'assets-source/project-media/serene-2br.webp.base64','1dc577ea2daa29c49874e22f6f33b52cd0a4e5e3a72067a8ebbf22d7989a0a5f',834,1179,'Official two-bedroom floor plan at The Serene','2')
  ]),
  'sparklz-by-danube':Object.freeze([
    media('sparklz-by-danube','hero','hero','https://danubeproperties.com/wp-content/uploads/2026/05/sparklz.jpg','d801b1e42a4975be2d0e910b57dec104f5c9a520ced7692289f5a2a72036debc',1280,685,'Sparklz by Danube project exterior','assets-source/project-media/sparklz-by-danube-hero.jpg.base64')
  ]),
  'w-residences-dubai-harbour':Object.freeze([
    media('w-residences-dubai-harbour','hero','hero','https://aradawebcontent.blob.core.windows.net/arada-com/2024/07/W-Residences-hero-banner-jpg.webp','b8e1c1b7eea2426ff70ff60e3f49e55bbeefe09c07a665db5ceefc61e312a4eb',1920,759,'Official W Residences Dubai Harbour exterior','assets-source/project-media/w-residences-dubai-harbour-hero.webp.base64'),
    media('w-residences-dubai-harbour','exterior-1','exterior','https://aradawebcontent.blob.core.windows.net/arada-com/2024/06/front-view-1-jpg.webp','1cd7f38e8c4696b9419e3137d4d2318467405c794814cdb24f361bbae6357e5f',1280,1080,'W Residences Dubai Harbour waterfront exterior','assets-source/project-media/w-residences-dubai-harbour-exterior-1.webp.base64'),
    media('w-residences-dubai-harbour','interior-1','interior','https://aradawebcontent.blob.core.windows.net/arada-com/2024/10/W-new-feature-6.jpg','495de5e0dc02451d568e540f7f1cc1969260c3cfbf61e9afc2423993111d6ba0',812,441,'W Residences Dubai Harbour residence interior','assets-source/project-media/w-residences-dubai-harbour-interior-1.jpg.base64'),
    media('w-residences-dubai-harbour','amenity-1','amenity','https://aradawebcontent.blob.core.windows.net/arada-com/2024/10/W-home-page.jpg','161f7664bac39824b5393708478fe6a39cf1b0200e24945c2153e9110446ac48',829,415,'W Residences Dubai Harbour amenity space','assets-source/project-media/w-residences-dubai-harbour-amenity-1.jpg.base64'),
    media('w-residences-dubai-harbour','lifestyle-1','lifestyle','https://aradawebcontent.blob.core.windows.net/arada-com/2024/07/W-residences-feature-11-jpg.webp','4be1d77f30f36064b1df9c6ea4acf21275100d63cbe0492d8f7920d92ecab4d7',829,415,'W Residences Dubai Harbour lifestyle setting','assets-source/project-media/w-residences-dubai-harbour-lifestyle-1.webp.base64')
  ]),
  'yas-riva':Object.freeze([
    media('yas-riva','hero','hero','https://asset.aldar.com/damascus/launch/mp-yasriva/yas_banner_01.jpg','6cd92c31fcb769a6421d19984dd381d81396ea63d894f716e1a769cfaf02ccdc',1200,675,'Yas Riva canal-front villas','assets-source/project-media/yas-riva-hero.jpg.base64'),
    media('yas-riva','exterior-1','exterior','https://asset.aldar.com/damascus/launch/mp-yasriva/yas_banner_03.jpg','3069aa442779a73c82fc5219e52d718b2cfee2c1154140cf71d73a1dac27fc94',2000,1100,'Yas Riva waterfront villa exterior','assets-source/project-media/yas-riva-exterior-1.jpg.base64'),
    media('yas-riva','interior-1','interior','https://asset.aldar.com/damascus/launch/mp-yasriva/refined_story.jpg','2a3c9b5587e193806abe1c14247c7601e4d0274b43b2c286bb99a126831fa023',2000,1380,'Yas Riva refined residence interior','assets-source/project-media/yas-riva-interior-1.jpg.base64'),
    media('yas-riva','amenity-1','amenity','https://asset.aldar.com/damascus/launch/mp-yasriva/tab_one_theme.jpg','8212bef7dd9544c41319b32259c46f0a8b35106e850a1e2c4bb93f671c6be6f3',1000,968,'Yas Riva community amenity','assets-source/project-media/yas-riva-amenity-1.jpg.base64'),
    media('yas-riva','lifestyle-1','lifestyle','https://asset.aldar.com/damascus/launch/mp-yasriva/lifestyle_banner.webp','4a7a1218f89344db4f11c3b96ea34ac850e2dfeae9f5be97c1e9f5e83c031c58',3583,2389,'Yas Riva waterfront lifestyle','assets-source/project-media/yas-riva-lifestyle-1.webp.base64')
  ]),
  'mar-casa':Object.freeze([
    media('mar-casa','hero','hero','https://www.deyaar.ae/wp-content/uploads/2023/07/image-3-1.jpg','2b7a1d79645ee70c2b8fa3a9a0082076962d74704ecf1a6ea4d4a75d143d3a7a',2080,1170,'Mar Casa tower exterior','assets-source/project-media/mar-casa-hero.jpg.base64'),
    media('mar-casa','exterior-1','exterior','https://www.deyaar.ae/wp-content/uploads/2023/07/Rectangle-144-2.jpg','eb48a62633206fe8181e50dc87e776db8315ca8ec93455a3b83989133ba54a42',960,960,'Mar Casa architectural exterior','assets-source/project-media/mar-casa-exterior-1.jpg.base64'),
    media('mar-casa','interior-1','interior','https://www.deyaar.ae/wp-content/uploads/2023/07/Rectangle-143-2-scaled.jpg','a635fefb960743d5a5925d090d5e0dcc58e20605ccd8605b47a3439a4cc7908f',2560,1071,'Mar Casa residence interior','assets-source/project-media/mar-casa-interior-1.jpg.base64'),
    media('mar-casa','amenity-1','amenity','https://www.deyaar.ae/wp-content/uploads/2023/07/Rectangle-23-2.jpg','5890e0a3edb262f1ccf79fd33411e81d5075de5008a5210a9c028791661a9eb9',1216,1216,'Mar Casa resident amenity','assets-source/project-media/mar-casa-amenity-1.jpg.base64'),
    media('mar-casa','lifestyle-1','lifestyle','https://www.deyaar.ae/wp-content/uploads/2023/07/Rectangle-15-4-2.jpg','00ddd294b5dab272a8eacc4b4bccf6992c1f40f058c320e780d7ff81a0d3ae38',1344,800,'Mar Casa waterfront lifestyle','assets-source/project-media/mar-casa-lifestyle-1.jpg.base64'),
    brochureMedia('mar-casa','location-map','location-map','https://www.deyaar.ae/wp-content/uploads/2023/07/MAR-CASA-Brochure.pdf',10,'assets-source/project-media/mar-map.webp.base64','ce9824d8ab24cd05a472b423cc62bd1e110df6d303d09e5fc30e40612f5b435d',1400,788,'Official Mar Casa location map'),
    brochureMedia('mar-casa','floor-plan-1br','floor-plan','https://www.deyaar.ae/wp-content/uploads/2023/07/MAR-CASA-Brochure.pdf',38,'assets-source/project-media/mar-1br.webp.base64','3136c2c7af7fbcc9b5c19131d1febdefc8439ac7497c90d5c16fff6cc86849a3',1400,788,'Official Mar Casa one-bedroom floor plan','1'),
    brochureMedia('mar-casa','floor-plan-2br','floor-plan','https://www.deyaar.ae/wp-content/uploads/2023/07/MAR-CASA-Brochure.pdf',45,'assets-source/project-media/mar-2br.webp.base64','5eea321c9131fec77d568707f3c06245c6f686b824ede6b16a215865421ad3ff',1400,788,'Official Mar Casa two-bedroom floor plan','2'),
    brochureMedia('mar-casa','floor-plan-3br','floor-plan','https://www.deyaar.ae/wp-content/uploads/2023/07/MAR-CASA-Brochure.pdf',51,'assets-source/project-media/mar-3br.webp.base64','0817dec33470b62184d605b094a4247b148f3c674b1722332b85bf618484b216',1400,788,'Official Mar Casa three-bedroom floor plan','3')
  ]),
  'olfah':Object.freeze([
    media('olfah','hero','hero','https://www.alefgroup.ae/wp-content/uploads/2026/04/Group-72743-scaled.jpg','2cef0904363167f48c64cee6d1ea5261de5945d902a6f01e4d1a28010f56d314',2560,978,'Olfah landscaped community','assets-source/project-media/olfah-hero.jpg.base64'),
    media('olfah','exterior-1','exterior','https://www.alefgroup.ae/wp-content/uploads/2026/05/Community-3.jpg','3bda4aabe7102a72874bd6c53a100761949a608f5be796413b7607f173161242',972,603,'Olfah residential exterior','assets-source/project-media/olfah-exterior-1.jpg.base64'),
    media('olfah','interior-1','interior','https://www.alefgroup.ae/wp-content/uploads/2026/05/Property-1.jpg','fb0835bf5bf6070e836268d3c6f2128e47e1fa1f239e89718eabd22d8f544717',1296,804,'Olfah apartment interior','assets-source/project-media/olfah-interior-1.jpg.base64'),
    media('olfah','amenity-1','amenity','https://www.alefgroup.ae/wp-content/uploads/2026/05/Community-4.jpg','d29ab40e2aab27b0168006aca5207f3706abb6157f5126014e7f239585dcad4a',972,603,'Olfah landscaped amenity','assets-source/project-media/olfah-amenity-1.jpg.base64'),
    media('olfah','lifestyle-1','lifestyle','https://www.alefgroup.ae/wp-content/uploads/2026/05/Community-5-2x.jpg','272c434a59202d6956c153cd4b5aaf47df867bc5a3b0f0d8a208474185e515f8',972,603,'Olfah community lifestyle','assets-source/project-media/olfah-lifestyle-1.jpg.base64')
  ])
});
