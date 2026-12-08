/**
 * Cada entrada es un hash con su valor (`v`) y sus etiquetas (`t`). Cada etiqueta tiene un
 * conjunto con las claves que la usan, de modo que invalidar no recorre la caché.
 *
 * Los scripts solo forman claves a partir del prefijo recibido y todas comparten el hash
 * slot del espacio de trabajo, así que también funcionan en Redis Cluster.
 */
const UNLINK_ENTRY = `
local function unlink_entry(entry, base)
  local tags = redis.call('HGET', entry, 't')
  if tags then
    for _, tag in ipairs(cjson.decode(tags)) do
      redis.call('SREM', base .. tag, entry)
    end
  end
  return redis.call('UNLINK', entry)
end
`;

/** KEYS: entradas. */
export const GET_MANY_SCRIPT = `
local values = {}
for index, entry in ipairs(KEYS) do
  values[index] = redis.call('HGET', entry, 'v')
end
return values
`;

/** KEYS: entrada. ARGV: base de etiquetas, valor, etiquetas en JSON, caducidad en ms o ''. */
export const SET_SCRIPT = `${UNLINK_ENTRY}
local entry, base, ttl = KEYS[1], ARGV[1], tonumber(ARGV[4])
unlink_entry(entry, base)
if ttl and ttl <= 0 then
  return 0
end
if ARGV[3] == '[]' then
  redis.call('HSET', entry, 'v', ARGV[2])
else
  redis.call('HSET', entry, 'v', ARGV[2], 't', ARGV[3])
  for _, tag in ipairs(cjson.decode(ARGV[3])) do
    local members = base .. tag
    local existed = redis.call('EXISTS', members) == 1
    local remaining = redis.call('PTTL', members)
    redis.call('SADD', members, entry)
    if not ttl then
      redis.call('PERSIST', members)
    elseif not existed or (remaining >= 0 and remaining < ttl) then
      redis.call('PEXPIRE', members, ttl)
    end
  end
end
if ttl then
  redis.call('PEXPIRE', entry, ttl)
end
return 1
`;

/** KEYS: entradas. ARGV: base de etiquetas. */
export const DELETE_SCRIPT = `${UNLINK_ENTRY}
for _, entry in ipairs(KEYS) do
  unlink_entry(entry, ARGV[1])
end
return 1
`;

/**
 * KEYS: conjunto de una etiqueta. ARGV: base de etiquetas, etiqueta y máximo de entradas por
 * llamada. Una entrada caducada y escrita de nuevo puede no llevar ya la etiqueta.
 */
export const INVALIDATE_SCRIPT = `${UNLINK_ENTRY}
local entries = redis.call('SPOP', KEYS[1], ARGV[3])
for _, entry in ipairs(entries) do
  local tags = redis.call('HGET', entry, 't')
  if tags then
    for _, tag in ipairs(cjson.decode(tags)) do
      if tag == ARGV[2] then
        unlink_entry(entry, ARGV[1])
        break
      end
    end
  end
end
return #entries
`;
