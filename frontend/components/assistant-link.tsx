import { useState, useEffect } from "react";
import { CheckCircle2, Copy, PlugZap, ShieldCheck, Trash2 } from "lucide-react";
import { api, money, time } from "@/lib/types";
import { Button } from "./ui/button";

const scopes = {
  browse: ["Browse only", "Search menus, compare meals and view the cart."],
  cart: [
    "Edit cart",
    "Also add, change or remove items. You confirm in Twiggy.",
  ],
  checkout: [
    "Checkout access",
    "Also preview, place, track and cancel orders. Use only with an assistant you trust.",
  ],
};
type Scope = keyof typeof scopes;
type Link = {
  active: boolean;
  scope: Scope;
  token?: string;
  expires: number;
  tools: string[];
};

async function probe(url: string, token: string) {
  const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
  ]);
  const client = new Client({
    name: "Twiggy connection check",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: {
      headers: { Authorization: "Bearer " + token },
      credentials: "omit",
    },
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    const result = await client.callTool({ name: "view_cart", arguments: {} });
    const cart = result.structuredContent;
    if (
      result.isError ||
      !cart ||
      typeof cart !== "object" ||
      !("total" in cart) ||
      typeof cart.total !== "number"
    )
      throw Error();
    return tools.length + " tools discovered · Cart " + money(cart.total);
  } finally {
    await client.close();
  }
}

export function AssistantLink({
  changed,
}: {
  changed: (expires: number) => void;
}) {
  const [scope, choose] = useState<Scope>("browse");
  const [link, setLink] = useState<Link>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [ok, setOk] = useState("");
  const url = window.location.origin + "/mcp";
  useEffect(() => {
    let alive = true;
    api<Link>("assistant")
      .then((data) => {
        if (alive) setLink(data);
      })
      .catch(() => {
        if (alive) setNote("Couldn’t read the connection. Reopen to retry.");
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!link?.active) return;
    const timeout = setTimeout(
      () => {
        setLink({ ...link, active: false, token: undefined });
        setNote("Access expired.");
        setOk("");
      },
      Math.max(0, link.expires * 1000 - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [link]);
  async function change(create: boolean) {
    setBusy(true);
    setNote("");
    setOk("");
    try {
      const result = await api<Link>(
        "assistant",
        create ? { scope } : undefined,
        create ? "POST" : "DELETE",
      );
      setLink(result);
      changed(result.expires ?? 0);
      if (!create) setNote("Access revoked.");
    } catch {
      setNote(
        "Couldn’t change the connection. Check your session and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy(value: string, what: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNote(what + " copied.");
    } catch {
      setNote("Clipboard access blocked. Select and copy the field manually.");
    }
  }
  return (
    <div className="assistant-link">
      <p>
        Use the same cart in any assistant that supports Streamable HTTP and
        bearer tokens.
      </p>
      <div className="endpoint">
        <code>{url}</code>
        <button aria-label="Copy MCP URL" onClick={() => copy(url, "URL")}>
          <Copy size={16} />
        </button>
      </div>
      {window.location.hostname.endsWith(".chatgpt.site") && (
        <p className="sub">
          This preview is private. Test here or use a public deployment for
          external assistants.
        </p>
      )}
      {link && !link.active && (
        <>
          <fieldset>
            <legend>Choose access for 15 minutes</legend>
            {(Object.keys(scopes) as Scope[]).map((s) => (
              <label key={s}>
                <input
                  name="scope"
                  type="radio"
                  checked={scope === s}
                  onChange={() => choose(s)}
                />
                <span>
                  <strong>{scopes[s][0]}</strong>
                  <small>{scopes[s][1]}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <Button disabled={busy} onClick={() => change(true)}>
            <PlugZap size={16} /> Create access token
          </Button>
        </>
      )}
      {link?.active && (
        <>
          <div className="connected">
            <ShieldCheck size={17} /> {scopes[link.scope][0]} · Expires{" "}
            {time(link.expires)}
          </div>
          {link.token ? (
            <>
              <p>
                Set the authorization type to Bearer. Copy this private token
                once. Keep it out of chat and screenshots.
              </p>
              <div className="endpoint">
                <input
                  type="password"
                  readOnly
                  aria-label="Temporary MCP token"
                  value={link.token}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  className="link"
                  onClick={() => copy(link.token!, "Token")}
                >
                  <Copy size={14} /> Copy token
                </button>
              </div>
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setNote("");
                  setOk("");
                  try {
                    setOk(await probe(url, link.token!));
                  } catch {
                    setNote(
                      "Connection check failed. Verify access or create a new token.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Test connection
              </Button>
            </>
          ) : (
            <p>
              Your token is hidden after closing. Revoke it to create another.
            </p>
          )}
          {ok && (
            <p role="status" className="connected">
              <CheckCircle2 size={17} />
              {ok}
            </p>
          )}
          <details>
            <summary>{link.tools.length} permitted tools</summary>
            {link.tools.map((t) => (
              <code className="block" key={t}>
                {t}
              </code>
            ))}
          </details>
          <button
            className="link"
            disabled={busy}
            onClick={() => change(false)}
          >
            <Trash2 size={16} /> Revoke access
          </button>
        </>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}
