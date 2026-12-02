-- Webcam links for the seeded resorts (only where none has been set on Organize).
UPDATE resorts SET cams_url = 'https://www.vail.com/the-mountain/mountain-conditions/mountain-cams.aspx' WHERE id = 'vail' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.breckenridge.com/the-mountain/mountain-conditions/mountain-cams.aspx' WHERE id = 'breck' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.keystoneresort.com/the-mountain/mountain-conditions/mountain-cams.aspx' WHERE id = 'keystone' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.arapahoebasin.com/mountain-cams/' WHERE id = 'abasin' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.coppercolorado.com/the-mountain/webcams' WHERE id = 'copper' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.winterparkresort.com/the-mountain/mountain-cams' WHERE id = 'winterpark' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.steamboat.com/the-mountain/mountain-cams' WHERE id = 'steamboat' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://skiloveland.com/webcams/' WHERE id = 'loveland' AND cams_url IS NULL;
UPDATE resorts SET cams_url = 'https://www.eldora.com/the-mountain/current-conditions/webcams/' WHERE id = 'eldora' AND cams_url IS NULL;
