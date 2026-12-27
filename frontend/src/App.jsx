import { useState, useEffect, useRef } from "react";
import {
  Plus, Send, Bot, Clock3, Database, Network,
  Moon, Sun, Menu, X, MessageSquare, Sparkles,
  LoaderCircle, AlertCircle, ArrowUpRight
} from "lucide-react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const API_URL = `${API_BASE_URL}/chat/stream`;

const suggestions = [
  "Compare inflation in 2008 and 2020.",
  "How did interest rates change during 2008?",
  "Compare employment in 2009 and 2020.",
  "Explain monetary policy changes in 2022."
];

function createChat() {
  return {
    id: crypto.randomUUID(),
    title: "New conversation",
    messages: []
  };
}

function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem("timetrace-chats"));

    if (Array.isArray(saved) && saved.length > 0) {
      return saved;
    }
  } catch {
    // Start a fresh conversation
  }

  return [createChat()];
}

// Link only source IDs actually supplied by the backend for this answer.
function linkCitations(content, sources = []) {
  const ids = new Set(sources.map(source => source.id));
  return content.replace(/\[([VG]\d+)\](?!\()/g, (match, id) =>
    ids.has(id) ? `[${id}](#tt-source-${id})` : match
  );
}

function openSource(messageId, sourceId) {
  const panel = document.getElementById(`sources-${messageId}`);
  const item = document.getElementById(`source-${messageId}-${sourceId}`);
  if (panel && item) {
    panel.open = true;
    item.open = true;
    item.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

// Build a view of retrieved Neo4j paths, or fall back to retrieved Pinecone evidence paths.
function buildEvidenceGraph(sources) {
  const levels = [[], [], [], []];
  const nodes = new Map();
  const edges = new Map();
  let omitted = 0;

  function addNode(level, key, label, sourceId) {
    const id = `${level}:${key}`;
    if (!nodes.has(id)) {
      const node = { id, label, sourceIds: [], level };
      nodes.set(id, node);
      levels[level].push(node);
    }
    const node = nodes.get(id);
    if (!node.sourceIds.includes(sourceId)) node.sourceIds.push(sourceId);
    return id;
  }

  function addEdge(from, to) {
    const key = JSON.stringify([from, to]);
    if (!edges.has(key)) edges.set(key, { from, to });
  }

  const hasNeo4j = sources.some(source => source.database === "Neo4j");

  for (const source of sources) {
    if (hasNeo4j && source.database !== "Neo4j") continue;
    const date = source.meeting_date || "";
    const year = date.match(/^\d{4}(?=-)/)?.[0];

    if (source.database === "Neo4j") {
      // A complete Neo4j path must have the document identity and topic returned by Neo4j.
      if (!year || !source.document_id || !source.topic) {
        omitted++;
        continue;
      }
      const y = addNode(0, year, year, source.id);
      const m = addNode(1, date, date, source.id);
      const d = addNode(2, source.document_id,
        `${source.document_type || "Document"} · ${source.document_id}`, source.id);
      const t = addNode(3, source.topic, source.topic, source.id);
      addEdge(y, m);
      addEdge(m, d);
      addEdge(d, t);
    } else {
      // Fallback to Pinecone vector metadata when Neo4j is unavailable.
      if (!year) {
        omitted++;
        continue;
      }
      const docType = source.document_type || "Document";
      const docKey = `${docType}:${date}`;
      const evidenceLabel = source.topic ? `${source.id} · ${source.topic}` : `${source.id} · ${docType}`;
      const y = addNode(0, year, year, source.id);
      const m = addNode(1, date, date, source.id);
      const d = addNode(2, docKey, `${docType} · ${date}`, source.id);
      const s = addNode(3, source.id, evidenceLabel, source.id);
      addEdge(y, m);
      addEdge(m, d);
      addEdge(d, s);
    }
  }

  for (const level of levels) level.sort((a, b) => a.label.localeCompare(b.label));
  return { levels, edges: [...edges.values()], omitted, hasNeo4j };
}

function buildEvidenceTimeline(sources) {
  const dates = new Map();
  let undated = 0;
  for (const source of sources) {
    const date = source.meeting_date || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      undated++;
      continue;
    }
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(source);
  }
  return { entries: [...dates.entries()].sort(([a], [b]) => a.localeCompare(b)), undated };
}

function EvidenceExplorer({ sources, messageId }) {
  const [view, setView] = useState(null);
  const [selected, setSelected] = useState(null);
  const graph = buildEvidenceGraph(sources);
  const timeline = buildEvidenceTimeline(sources);
  const colors = ["#2563eb", "#0f766e", "#7c3aed", "#b45309"];
  const headings = ["Year", "Meeting", "Document", "Topic"];
  const relations = ["HAS_MEETING", "HAS_DOCUMENT", "MENTIONS"];
  const height = Math.max(200, 78 + Math.max(...graph.levels.map(level => level.length)) * 58);
  const positions = new Map();
  graph.levels.forEach((level, column) => {
    level.forEach((node, index) => {
      positions.set(node.id, {
        ...node,
        x: 100 + column * 220,
        y: 70 + index * 58 + (height - 78 - level.length * 58) / 2
      });
    });
  });
  const activeNode = positions.get(selected);
  const neoCount = sources.filter(source => source.database === "Neo4j").length;

  function chooseView(next) {
    setView(previous => previous === next ? null : next);
    setSelected(null);
  }

  return (
    <section className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Network size={17} className="text-indigo-500" /> Evidence explorer
        </div>
        <div className="flex flex-wrap gap-2">
          {[["graph", "Knowledge graph", Network], ["timeline", "Timeline", Clock3]].map(([key, label, Icon]) => (
            <button key={key} type="button" aria-expanded={view === key}
              onClick={() => chooseView(key)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${view === key ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" : "border-slate-200 hover:border-indigo-400 dark:border-slate-700"}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
      {view === "graph" && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {graph.hasNeo4j
              ? `Retrieved Neo4j paths (${neoCount} graph sources).`
              : `Retrieved vector evidence paths (${sources.length} Pinecone sources).`}{" "}
            Select a node to inspect its evidence.
            {graph.omitted > 0 && ` ${graph.omitted} incomplete paths omitted.`}
          </p>
          {positions.size === 0 ? (
            <p className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">No complete graph paths retrieved for this answer. The timeline may still contain vector evidence.</p>
          ) : (
            <>
              <div className="max-h-110 overflow-auto rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-[#0b101b]">
                <svg viewBox={`0 0 860 ${height}`} style={{ width: "100%", minWidth: 760, height: "auto", display: "block" }}
                  aria-label="Retrieved year, meeting, document and topic relationships">
                  {headings.map((heading, i) => (
                    <text key={heading} x={100 + i * 220} y="23" textAnchor="middle" fontSize="13" fontWeight="600" fill="currentColor">{heading}</text>
                  ))}
                  {relations.map((relation, i) => (
                    <text key={relation} x={210 + i * 220} y="44" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.7">{relation}</text>
                  ))}
                  {graph.edges.map(({ from, to }) => {
                    const a = positions.get(from), b = positions.get(to);
                    const highlighted = selected === from || selected === to;
                    return <path key={JSON.stringify([from, to])}
                      d={`M ${a.x + 83} ${a.y} C ${a.x + 110} ${a.y}, ${b.x - 110} ${b.y}, ${b.x - 83} ${b.y}`}
                      fill="none" stroke={highlighted ? "#818cf8" : "#94a3b8"} strokeWidth={highlighted ? 2.5 : 1.25} opacity={highlighted ? 1 : 0.65} />;
                  })}
                  {[...positions.values()].map(node => (
                    <g key={node.id} role="button" tabIndex={0} aria-label={`${headings[node.level]} ${node.label}, ${node.sourceIds.length} sources`}
                      aria-pressed={selected === node.id} className="cursor-pointer outline-none focus-visible:opacity-70"
                      onClick={() => setSelected(node.id)}
                      onKeyDown={event => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault(); setSelected(node.id);
                        }
                      }}>
                      <title>{node.label}</title>
                      <rect x={node.x - 83} y={node.y - 19} width="166" height="38" rx="9" fill={colors[node.level]}
                        stroke={selected === node.id ? "#a5b4fc" : "transparent"} strokeWidth="3" />
                      <text x={node.x} y={node.y + 4} textAnchor="middle" fill="white" fontSize="11" fontWeight="600" pointerEvents="none">
                        {node.label.length > 23 ? node.label.slice(0, 21) + "…" : node.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
              {activeNode && (
                <div className="rounded-lg border border-indigo-400/40 p-3">
                  <p className="text-xs text-slate-500">{headings[activeNode.level]} · {activeNode.sourceIds.length} retrieved sources</p>
                  <p className="mt-1 text-sm font-semibold wrap-break-word">{activeNode.label}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {activeNode.sourceIds.map(id => (
                      <button key={id} type="button" onClick={() => openSource(messageId, id)}
                        className="rounded-md bg-indigo-500/10 px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-300">View {id}</button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {view === "timeline" && (
        <div className="mt-3">
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Meeting dates of retrieved evidence, not a complete history of policy events. Publication dates are available in each source.
            {timeline.undated > 0 && ` ${timeline.undated} undated sources omitted.`}
          </p>
          {timeline.entries.length === 0 ? <p className="text-sm">No dated evidence retrieved.</p> : (
            <div className="max-h-110 overflow-y-auto pl-2">
              {timeline.entries.map(([date, items]) => (
                <div key={date} className="relative border-l-2 border-indigo-400/50 pb-4 pl-5 last:pb-1">
                  <span className="absolute -left-1.5 top-1 h-2.5 w-2.5 rounded-full bg-indigo-500" />
                  <p className="text-sm font-semibold">{date}</p>
                  <div className="mt-2 space-y-1.5">
                    {items.map(source => (
                      <button key={source.id} type="button" onClick={() => openSource(messageId, source.id)}
                        className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs hover:border-indigo-500 dark:border-slate-700">
                        <span className="font-semibold text-indigo-500">{source.id}</span>
                        <span>{source.document_type || "Document"}</span>
                        {source.topic && <span className="text-slate-500 dark:text-slate-400">· {source.topic}</span>}
                        <span className="ml-auto text-slate-500 dark:text-slate-400">{source.database}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function App() {
  const [chats, setChats] = useState(loadChats);
  const [activeId, setActiveId] = useState(chats[0].id);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [dark, setDark] = useState(true);
  const [sidebar, setSidebar] = useState(false);

  const bottomRef = useRef(null);
  const requestInProgress = useRef(false);

  const activeChat = chats.find(chat => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => {
    // Save completed chats instead of writing to storage for every token.
    if (!loading) {
      try {
        localStorage.setItem("timetrace-chats", JSON.stringify(chats));
      } catch (error) {
        console.warn("Unable to save chat history:", error);
      }
    }
  }, [chats, loading]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: loading ? "auto" : "smooth" });
  }, [messages, loading]);

  function newChat() {
    if (loading) return;

    const chat = createChat();

    setChats(prev => [chat, ...prev]);
    setActiveId(chat.id);
    setInput("");
    setSidebar(false);
  }

  function addMessage(chatId, message) {
    setChats(prev =>
      prev.map(chat =>
        chat.id === chatId
          ? {
              ...chat,
              title: chat.messages.length === 0
                ? message.content.slice(0, 35)
                : chat.title,
              messages: [...chat.messages, message]
            }
          : chat
      )
    );
  }

  async function sendMessage(text = input) {
    const question = text.trim();

    if (!question || requestInProgress.current) return;

    requestInProgress.current = true;
    const chatId = activeId;
    const messageId = crypto.randomUUID();

    addMessage(chatId, {
      role: "user",
      content: question
    });

    setInput("");
    setLoading(true);

    function updateAnswer(changes) {
      setChats(prev =>
        prev.map(chat =>
          chat.id === chatId
            ? {
                ...chat,
                messages: chat.messages.map(message =>
                  message.id === messageId
                    ? { ...message, ...changes }
                    : message
                )
              }
            : chat
        )
      );
    }

    let answer = "";
    let assistantAdded = false;

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: question,
          session_id: chatId
        })
      });

      if (!response.ok || !response.body) {
        throw new Error(`Server error: ${response.status}`);
      }

      addMessage(chatId, {
        id: messageId,
        role: "assistant",
        content: ""
      });
      assistantAdded = true;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;

      // FastAPI returns one JSON event per line (NDJSON).
      function processEvent(line) {
        if (!line.trim()) return;

        const data = JSON.parse(line);

        if (data.type === "token") {
          answer += data.text;
          updateAnswer({ content: answer });
        } else if (data.type === "meta") {
          updateAnswer({
            action: data.action,
            resolvedQuestion: data.resolved_question
          });
        } else if (data.type === "sources") {
          updateAnswer({ sources: Array.isArray(data.sources) ? data.sources : [] });
        } else if (data.type === "done") {
          answer = data.answer;
          completed = true;
          updateAnswer({
            content: answer,
            action: data.action,
            resolvedQuestion: data.resolved_question
          });
        } else if (data.type === "error") {
          throw new Error(data.message || "Answer generation failed");
        }
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop();

          for (const line of lines) {
            processEvent(line);
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) processEvent(buffer);

        if (!completed) {
          throw new Error("Incomplete response from the server");
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    } catch (error) {
      // Remove an empty assistant bubble; keep any partial answer visible.
      if (assistantAdded && !answer) {
        setChats(prev => prev.map(chat =>
          chat.id === chatId
            ? { ...chat, messages: chat.messages.filter(m => m.id !== messageId) }
            : chat
        ));
      }

      addMessage(chatId, {
        role: "error",
        content: "Unable to complete the response. Please check the backend connection. " + error.message
      });
    } finally {
      requestInProgress.current = false;
      setLoading(false);
    }
  }

  return (
    <div className={dark ? "dark" : ""}>

      <div className="flex h-dvh overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0b101b] dark:text-slate-100">

        {/* Mobile sidebar overlay */}
        {sidebar && (
          <div
            className="fixed inset-0 z-20 bg-black/50 md:hidden"
            onClick={() => setSidebar(false)}
          />
        )}

        {/* Sidebar */}
        <aside className={`
          fixed inset-y-0 left-0 z-30 w-72 flex-col
          border-r border-slate-200 bg-white
          dark:border-slate-800 dark:bg-[#101724]
          md:static md:flex
          ${sidebar ? "flex" : "hidden"}
        `}>

          <div className="p-5">
            <div className="flex items-center gap-3">

              <div className="rounded-xl bg-indigo-600 p-3 text-white">
                <Clock3 size={24} />
              </div>

              <div>
                <h1 className="text-xl font-bold">TimeTrace AI</h1>
                <p className="text-xs text-slate-500">
                  Temporal Intelligence
                </p>
              </div>

              <button
                onClick={() => setSidebar(false)}
                className="ml-auto md:hidden"
                aria-label="Close sidebar"
              >
                <X size={20} />
              </button>

            </div>

            <button
              onClick={newChat}
              disabled={loading}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 p-3 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus size={19} />
              New Research
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4">

            <p className="mb-3 px-2 text-xs font-semibold uppercase tracking-widest text-slate-500">
              Chat History
            </p>

            {chats.map(chat => (
              <button
                key={chat.id}
                disabled={loading}
                onClick={() => {
                  setActiveId(chat.id);
                  setSidebar(false);
                }}
                className={`mb-2 flex w-full items-center gap-3 rounded-lg p-3 text-left text-sm
                  ${activeId === chat.id
                    ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
              >
                <MessageSquare size={17} className="shrink-0" />
                <span className="truncate">{chat.title}</span>
              </button>
            ))}

          </div>

          {/* Technology information */}
          <div className="space-y-3 border-t border-slate-200 p-5 text-sm dark:border-slate-800">

            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              Research Engine
            </p>

            <div className="flex items-center gap-3">
              <Database size={17} className="text-emerald-500" />
              Pinecone Vector DB
            </div>

            <div className="flex items-center gap-3">
              <Network size={17} className="text-violet-500" />
              Neo4j Knowledge Graph
            </div>

            <div className="flex items-center gap-3">
              <Bot size={17} className="text-sky-500" />
              Cloudflare Qwen + OpenRouter
            </div>

            <div className="flex items-center gap-3">
              <Sparkles size={17} className="text-amber-500" />
              LangGraph Agent
            </div>

            <p className="pt-3 text-xs text-slate-500">
              Developed by Sandeep Kushwaha
            </p>
          </div>

        </aside>

        {/* Main chat section */}
        <main className="flex min-w-0 flex-1 flex-col">

          {/* Header */}
          <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">

            <div className="flex items-center gap-3">
              <button
                className="md:hidden"
                onClick={() => setSidebar(true)}
                aria-label="Open sidebar"
              >
                <Menu />
              </button>

              <div>
                <h2 className="font-semibold">Research Workspace</h2>
                <p className="text-xs text-slate-500">
                  Temporal Hybrid GraphRAG
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">

              <span className="hidden rounded-full bg-indigo-100 px-3 py-1 text-xs text-indigo-700 sm:block dark:bg-indigo-950 dark:text-indigo-300">
                Cloud AI
              </span>

              <button
                onClick={() => setDark(!dark)}
                className="rounded-lg p-2 hover:bg-slate-200 dark:hover:bg-slate-800"
                aria-label="Toggle theme"
              >
                {dark ? <Sun size={21} /> : <Moon size={21} />}
              </button>

            </div>
          </header>

          {/* Chat messages */}
          <div className="flex-1 overflow-y-auto px-4 py-8 md:px-8">

            {messages.length === 0 && (
              <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center">

                <div className="mx-auto mb-6 rounded-3xl bg-linear-to-br from-indigo-600 to-violet-600 p-5 text-white shadow-xl">
                  <Clock3 size={42} />
                </div>

                <h1 className="text-center text-4xl font-bold tracking-tight md:text-5xl">
                  Explore history.
                  <span className="block text-indigo-500">
                    Understand change.
                  </span>
                </h1>

                <p className="mx-auto mt-5 max-w-xl text-center leading-relaxed text-slate-500 dark:text-slate-400">
                  Research historical economic events using
                  temporal reasoning, semantic search and
                  knowledge graph intelligence.
                </p>

                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {["2000–2026 Dataset", "17,595 Vectors", "Hybrid GraphRAG"].map(item => (
                    <span
                      key={item}
                      className="rounded-full border border-slate-300 px-3 py-1 text-xs dark:border-slate-700"
                    >
                      {item}
                    </span>
                  ))}
                </div>

                <div className="mt-10 grid gap-3 sm:grid-cols-2">

                  {suggestions.map(question => (
                    <button
                      key={question}
                      onClick={() => sendMessage(question)}
                      disabled={loading}
                      className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left text-sm transition hover:border-indigo-500 hover:shadow-md dark:border-slate-800 dark:bg-[#141c2b] dark:hover:border-indigo-500"
                    >
                      <Sparkles size={18} className="shrink-0 text-indigo-500" />
                      <span className="flex-1">{question}</span>
                      <ArrowUpRight size={17} className="text-slate-400" />
                    </button>
                  ))}

                </div>

              </div>
            )}

            <div className="mx-auto max-w-4xl space-y-8">

              {messages.map((message, index) => (
                <div key={index}>

                  {message.role === "user" ? (

                    <div className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-indigo-600 px-5 py-3 text-white">
                        {message.content}
                      </div>
                    </div>

                  ) : message.role === "error" ? (

                    <div className="flex gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-500">
                      <AlertCircle className="shrink-0" />
                      {message.content}
                    </div>

                  ) : (

                    <div className="flex items-start gap-3">

                      <div className="shrink-0 rounded-xl bg-indigo-600 p-2.5 text-white">
                        <Bot size={23} />
                      </div>

                      <div className="min-w-0 flex-1">

                        <div className="mb-3 flex flex-wrap items-center gap-3">

                          <span className="font-semibold">
                            TimeTrace AI
                          </span>

                          {message.action && (
                            <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                              {message.action === "research"
                                ? "Hybrid Research"
                                : "Conversation"}
                            </span>
                          )}

                        </div>

                        {message.action === "research" && message.resolvedQuestion && (
                          <div className="mb-4 rounded-lg border-l-2 border-indigo-500 bg-indigo-500/5 p-3 text-xs text-slate-500 dark:text-slate-400">
                            Research query: {message.resolvedQuestion}
                          </div>
                        )}

                        <div className="markdown leading-relaxed">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              a: ({ href, children }) => {
                                if (href?.startsWith("#tt-source-") && message.id) {
                                  const sourceId = href.slice("#tt-source-".length);
                                  return (
                                    <button
                                      type="button"
                                      className="mx-0.5 inline-flex rounded-md bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-950 dark:text-indigo-300"
                                      onClick={() => openSource(message.id, sourceId)}
                                      aria-label={`View source ${sourceId}`}
                                    >
                                      {children}
                                    </button>
                                  );
                                }
                                return <a href={href}>{children}</a>;
                              }
                            }}
                          >
                            {linkCitations(message.content, message.sources)}
                          </ReactMarkdown>
                        </div>

                        {message.id && message.sources?.length > 0 && (
                          <EvidenceExplorer sources={message.sources} messageId={message.id} />
                        )}

                        {message.sources?.length > 0 && (
                          <details
                            id={`sources-${message.id}`}
                            className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
                          >
                            <summary className="cursor-pointer text-sm font-semibold text-indigo-600 dark:text-indigo-300">
                              Retrieved evidence ({message.sources.length})
                            </summary>
                            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                              Source IDs are checked against retrieved evidence. Check the text to verify each claim.
                            </p>
                            <div className="mt-3 space-y-2">
                              {message.sources.map(source => (
                                <details
                                  key={source.id}
                                  id={`source-${message.id}-${source.id}`}
                                  className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"
                                >
                                  <summary className="cursor-pointer text-sm font-medium">
                                    <span className="mr-2 text-indigo-500">{source.id}</span>
                                    {source.database} · {source.meeting_date || "Date unavailable"}
                                  </summary>
                                  <div className="mt-3 space-y-2 text-sm">
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      <p>Document: {source.document_type || "Unavailable"}</p>
                                      <p>Meeting date: {source.meeting_date || "Unavailable"}</p>
                                      <p>Release date: {source.release_date || "Unavailable"}</p>
                                      {source.document_id && <p>Document ID: {source.document_id}</p>}
                                      {source.topic && <p>Topic: {source.topic}</p>}
                                    </div>
                                    <p className="whitespace-pre-wrap wrap-break-word leading-relaxed">{source.evidence}</p>
                                  </div>
                                </details>
                              ))}
                            </div>
                          </details>
                        )}

                      </div>

                    </div>

                  )}

                </div>
              ))}

              {/* Loading indicator */}
              {loading && (
                <div className="flex items-center gap-3 text-indigo-500">

                  <LoaderCircle size={23} className="animate-spin" />

                  <div>
                    <p className="text-sm font-medium">
                      {messages.at(-1)?.role === "assistant" && messages.at(-1)?.content
                        ? "Generating answer..."
                        : "Processing your question..."}
                    </p>
                    <p className="text-xs text-slate-500">
                      AI is retrieving and verifying historical evidence.
                    </p>
                  </div>

                </div>
              )}

              <div ref={bottomRef} />

            </div>
          </div>

          {/* Input area */}
          <footer className="px-4 pb-5 pt-2">

            <form
              onSubmit={event => {
                event.preventDefault();
                sendMessage();
              }}
              className="mx-auto flex max-w-4xl items-end gap-3 rounded-2xl border border-slate-300 bg-white p-3 shadow-lg focus-within:border-indigo-500 dark:border-slate-700 dark:bg-[#141c2b]"
            >

              <textarea
                value={input}
                onChange={event => setInput(event.target.value)}
                placeholder="Ask about historical economic events..."
                rows={2}
                className="w-full resize-none bg-transparent p-2 outline-none"
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
              />

              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="rounded-xl bg-indigo-600 p-3 text-white hover:bg-indigo-500 disabled:opacity-40"
                aria-label="Send message"
              >
                {loading
                  ? <LoaderCircle size={21} className="animate-spin" />
                  : <Send size={21} />}
              </button>

            </form>

            <p className="mt-3 text-center text-xs text-slate-500">
              TimeTrace AI · FOMC Statements & Minutes · Research purposes
            </p>

          </footer>

        </main>
      </div>
    </div>
  );
}
