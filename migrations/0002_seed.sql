-- Starter resorts from the brainstorm doc. Elevations, drive times (from central Denver
-- Denver), acreage and crowd draw are approximate; edit them in the app.
-- SNOTEL triplets were checked against the NRCS AWDB station list.
INSERT INTO resorts (id, name, region, lat, lon, base_ft, summit_ft, forecast_ft, snotel, drive_min, acres, crowd, pinned, sort_order, report_url, caic_url) VALUES
('loveland',   'Loveland',        'I-70',            39.6650, -105.8950, 10800, 13000, 11900, '["602:CO:SNTL"]', 65, 1800, 1.0, 1, 1, 'https://skiloveland.com/snow-report/', 'https://avalanche.state.co.us/'),
('abasin',     'Arapahoe Basin',  'I-70',            39.6360, -105.8760, 10800, 13050, 12000, '["505:CO:SNTL"]', 80, 1428, 0.9, 1, 2, 'https://www.arapahoebasin.com/snow-report/', 'https://avalanche.state.co.us/'),
('winterpark', 'Winter Park',     'I-70 (Berthoud)', 39.8700, -105.7800,  9000, 12100, 10800, '["335:CO:SNTL"]', 95, 3081, 0.7, 1, 3, 'https://www.winterparkresort.com/the-mountain/mountain-report', 'https://avalanche.state.co.us/'),
('steamboat',  'Steamboat',       'Northern',        40.4600, -106.7700,  6900, 10600,  9500, '["825:CO:SNTL","457:CO:SNTL"]', 190, 2965, 0.25, 1, 4, 'https://www.steamboat.com/the-mountain/mountain-report', 'https://avalanche.state.co.us/'),
('copper',     'Copper Mountain', 'Summit',          39.4900, -106.1600,  9700, 12300, 11000, '["415:CO:SNTL"]', 95, 2465, 0.75, 0, 5, 'https://www.coppercolorado.com/the-mountain/conditions-weather/snow-report', 'https://avalanche.state.co.us/'),
('breck',      'Breckenridge',    'Summit',          39.4767, -106.0780,  9600, 13000, 11500, '["531:CO:SNTL"]', 110, 2908, 0.85, 0, 6, 'https://www.breckenridge.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', 'https://avalanche.state.co.us/'),
('keystone',   'Keystone',        'Summit',          39.5880, -105.9450,  9300, 12400, 11000, '["505:CO:SNTL"]', 85, 3148, 0.8, 0, 7, 'https://www.keystoneresort.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', 'https://avalanche.state.co.us/'),
('vail',       'Vail',            'I-70',            39.6100, -106.3600,  8100, 11600, 10500, '["842:CO:SNTL"]', 120, 5317, 0.6, 0, 8, 'https://www.vail.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', 'https://avalanche.state.co.us/'),
('eldora',     'Eldora',          'Northern (Front Range)', 39.9380, -105.5900, 9200, 10600, 10000, '["564:CO:SNTL"]', 60, 680, 0.8, 0, 9, 'https://www.eldora.com/the-mountain/current-conditions/snow-report-weather/', 'https://avalanche.state.co.us/');

INSERT INTO groups (id, name, sort_order) VALUES (1, 'Ikon', 1), (2, 'Epic', 2), (3, 'Day trips', 3);
INSERT INTO resort_groups (resort_id, group_id) VALUES
('abasin', 1), ('winterpark', 1), ('steamboat', 1), ('copper', 1), ('eldora', 1),
('breck', 2), ('keystone', 2), ('vail', 2),
('loveland', 3), ('abasin', 3), ('winterpark', 3), ('copper', 3), ('keystone', 3), ('eldora', 3);
