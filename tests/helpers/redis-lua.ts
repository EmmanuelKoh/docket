import fengari from 'fengari';

const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;

type Reply = string | number | null | Reply[];
export type RedisCall = (command: string, ...args: string[]) => Reply;

function push(L: unknown, reply: Reply) {
  if (reply === null) lua.lua_pushboolean(L, false);
  else if (typeof reply === 'number') lua.lua_pushinteger(L, reply);
  else if (typeof reply === 'string') {
    lua.lua_pushstring(L, to_luastring(reply));
  } else {
    lua.lua_newtable(L);
    reply.forEach((item, i) => {
      push(L, item);
      lua.lua_rawseti(L, -2, i + 1);
    });
  }
}

function read(L: unknown, index: number): Reply {
  switch (lua.lua_type(L, index)) {
    case lua.LUA_TNUMBER:
      return Math.trunc(lua.lua_tonumber(L, index));
    case lua.LUA_TSTRING:
      return lua.lua_tojsstring(L, index);
    case lua.LUA_TBOOLEAN:
      return lua.lua_toboolean(L, index) ? 1 : null;
    case lua.LUA_TTABLE: {
      const items: Reply[] = [];
      for (let i = 1; ; i++) {
        lua.lua_rawgeti(L, index, i);
        const item = lua.lua_isnil(L, -1) ? null : read(L, lua.lua_gettop(L));
        lua.lua_pop(L, 1);
        if (item === null) return items;
        items.push(item);
      }
    }
    default:
      return null;
  }
}

// Limit (Redis): an empty reply is false in a script, and a number that a
// script returns is cut to an integer.
// https://redis.io/docs/latest/develop/programmability/lua-api/
export function evalRedisScript(
  script: string,
  keys: string[],
  args: (string | number)[],
  redisCall: RedisCall,
): Reply {
  let refused: unknown;
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (l: unknown) => {
    const [command, ...rest] = Array.from(
      { length: lua.lua_gettop(l) },
      (_, i) => to_jsstring(lauxlib.luaL_tolstring(l, i + 1)),
    );
    try {
      push(l, redisCall(command.toUpperCase(), ...rest));
      return 1;
    } catch (err) {
      refused = err;
      return lauxlib.luaL_error(l, to_luastring('redis.call failed'));
    }
  });
  lua.lua_setfield(L, -2, to_luastring('call'));
  lua.lua_setglobal(L, to_luastring('redis'));
  push(L, keys);
  lua.lua_setglobal(L, to_luastring('KEYS'));
  push(L, args.map(String));
  lua.lua_setglobal(L, to_luastring('ARGV'));

  const failed =
    lauxlib.luaL_loadstring(L, to_luastring(script)) ||
    lua.lua_pcall(L, 0, 1, 0);
  if (refused) throw refused;
  if (failed) throw new Error(`Redis script: ${lua.lua_tojsstring(L, -1)}`);
  return read(L, lua.lua_gettop(L));
}
