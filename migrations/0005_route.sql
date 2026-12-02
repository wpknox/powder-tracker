-- Custom resorts can pick a route from Denver (see customRoutes in src/lib/core/drive.ts).
ALTER TABLE resorts ADD COLUMN route TEXT;
