"use strict";

globalThis.YKCloud = (() => {
  async function connect(config) {
    if (!config) throw new Error("Missing Supabase configuration");
    if (!globalThis.supabase?.createClient) {
      await new Promise((resolve,reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0";
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          reject(new Error("Could not load Supabase"));
        };
        document.head.append(script);
      });
    }
    return globalThis.supabase.createClient(config.url,config.publishableKey);
  }

  function unwrap({data,error}) {
    if (error) throw error;
    return data;
  }

  const staffFields = "user_id,username,approved,role,is_owner";
  const profile = async (client,id) => unwrap(await client.from("yk_staff").select(staffFields).eq("user_id",id).maybeSingle());
  const load = async client => unwrap(await client.from("yk_workspace").select("data,revision").eq("id",1).single());
  const staffList = async client => unwrap(await client.from("yk_staff").select(staffFields).order("approved").order("username"));
  async function pendingCount(client) {
    const result = await client.from("yk_staff").select("user_id",{head:true,count:"exact"}).eq("approved",false);
    if (result.error) throw result.error;
    return result.count;
  }
  const saveRole = async (client,member,changes) => unwrap(await client.from("yk_staff").update(changes)
    .eq("user_id",member.user_id).eq("approved",member.approved).eq("role",member.role).select(staffFields).maybeSingle());
  const resetPassword = async (client,userId,password) => unwrap(await client.functions.invoke("reset-password",{body:{userId,password}}));

  function writer(client, workspace, onStatus) {
    // Each save compares the revision last loaded or saved by this tab.
    let revision = workspace.revision;
    let saved = JSON.stringify(workspace.data), draft = saved;
    let timer, pending, closed = false, conflict = false;
    const isDirty = () => draft !== saved || Boolean(pending);

    function queue(data) {
      draft = JSON.stringify(data);
      clearTimeout(timer);
      if (closed || conflict) return;
      onStatus(isDirty() ? "pending" : "saved");
      if (isDirty() && !pending) timer = setTimeout(flush,450);
    }

    async function flush() {
      clearTimeout(timer);
      if (closed || conflict) return false;
      if (pending) return (await pending) && flush();
      if (draft === saved) return true;
      const snapshot = draft;
      pending = (async () => {
        try {
          const {data,error} = await client.from("yk_workspace").update({data:JSON.parse(snapshot)})
            .eq("id",1).eq("revision",revision).select("revision").maybeSingle();
          if (error) throw error;
          if (!data) {
            conflict = true;
            if (!closed) onStatus("conflict");
            return false;
          }
          revision = data.revision;
          saved = snapshot;
          if (!closed) onStatus(draft === saved ? "saved" : "pending");
          return true;
        } catch {
          if (!closed) onStatus("error");
          return false;
        }
      })();
      const success = await pending;
      pending = null;
      if (success && !closed && draft !== saved) return flush();
      return success;
    }

    return {queue,flush,isDirty,close() { closed = true; clearTimeout(timer); }};
  }

  return {connect,profile,load,staffList,pendingCount,saveRole,resetPassword,writer};
})();
if (typeof module !== "undefined") module.exports = globalThis.YKCloud;
