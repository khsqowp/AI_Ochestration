-- Vulners bills per lookup string (software audit) or per call (CVE reference search). Neither
-- StackCveService nor CvePocService cached anything, so repeat lookups of the same product/version
-- or CVE ID kept re-spending credits -- burned 24 of a 100/month free-tier quota in a single day.
CREATE TABLE vulners_cache (
  cache_key VARCHAR(64) NOT NULL PRIMARY KEY,
  response_json MEDIUMTEXT NOT NULL,
  fetched_at TIMESTAMP NOT NULL
);
