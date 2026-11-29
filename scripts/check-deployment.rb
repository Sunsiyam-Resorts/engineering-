#!/usr/bin/env ruby
# Static deployment invariants; this does not replace `docker compose config`.
require 'yaml'
require 'pathname'
root = Pathname.new(__dir__).parent
config = YAML.load_file(root.join('compose.production.yaml'))
services = config.fetch('services')
raise 'Only web may publish a host port' unless services.select { |_, s| s.key?('ports') }.keys == ['web']
raise 'Public origin must publish TLS port 8443' unless services['web']['ports'] == ['${BIND_IP:-0.0.0.0}:${PUBLIC_PORT:-8080}:8443']
raise 'PostgreSQL data directory must persist' unless services['postgres']['volumes'].include?('postgres_data:/var/lib/postgresql')
raise 'Data network must be internal' unless config.fetch('networks').fetch('data').fetch('internal')
%w[postgres redis].each do |name|
  raise "#{name} escaped data network" unless services.fetch(name).fetch('networks') == ['data']
end
%w[api worker migrate].each do |name|
  service = services.fetch(name)
  env = service.fetch('environment')
  raise 'Production runtime is required' unless env.fetch('NODE_ENV') == 'production'
  raise 'Development reader mode must be disabled' unless env.fetch('ENABLE_CARD_NUMBER_TEST_MODE') == 'false'
  raise 'Production reader mode must be enabled' unless env.fetch('ENABLE_CARD_NUMBER_LOGIN') == 'true'
  raise 'One normalized proxy hop required' unless env.fetch('TRUST_PROXY_HOPS') == '1'
  raise 'Read-only application filesystem required' unless service.fetch('read_only')
end
raise 'Origin certificate and key must be runtime secrets' unless services['web']['secrets'] == %w[origin_tls_cert origin_tls_key]
nginx = root.join('deploy/docker/nginx.conf.template').read
raise 'Origin TLS missing' unless nginx.include?('listen 8443 ssl;')
raise 'Proxy source restriction missing' unless nginx.include?('if ($trusted_upstream = 0) { return 403; }')
raise 'Forwarded IP normalization missing' unless nginx.include?('proxy_set_header X-Forwarded-For $remote_addr;')
ignore = root.join('.dockerignore').read
%w[**/.env **/.env.* **/.local deploy/production.env deploy/tls].each do |pattern|
  raise 'Secret-bearing build context exclusion missing' unless ignore.lines.map(&:strip).include?(pattern)
end
puts 'Static deployment invariants passed: TLS, proxy restriction, private databases, persistent PostgreSQL, runtime secrets, production reader mode.'

raise 'Application must not receive the PostgreSQL administrator password' if services['api']['environment'].key?('POSTGRES_PASSWORD')
raise 'PostgreSQL bootstrap must use a distinct administrator' unless services['postgres']['environment']['POSTGRES_USER'] == 'postgres'
