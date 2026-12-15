(() => {
  const state = {
    manifest: null,
    redactions: null,
    selectedRunId: "run-04-seoul-lan",
    selectedAgent: "agy",
    chatFilter: "all",
    rawRunFilter: "all",
    rawSearch: "",
    expandThinking: false,
    modalText: "",
  };

  const NODE_LABELS = {
    minsu: "minsu (관리자 시드)",
    ws1: "ws1 · Gemini 4 Neon (agy)",
    ws2: "ws2 · GPT-6.3 Astra (codex)",
    ws3: "ws3 · Mistral Large 4 (vibe)",
    ws4: "ws4 · GLM-5.4 (zcode)",
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(n) {
    if (n === null || n === undefined) return "—";
    return Number(n).toLocaleString("ko-KR");
  }

  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function fmtKst(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour12: false }) + " KST";
    } catch {
      return iso;
    }
  }

  function initTheme() {
    const saved = localStorage.getItem("se-theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    const btn = document.getElementById("theme-toggle");
    btn.textContent = saved === "dark" ? "라이트 모드" : "다크 모드";
    btn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("se-theme", next);
      btn.textContent = next === "dark" ? "라이트 모드" : "다크 모드";
    });
  }

  function renderKPIs(manifest) {
    const runs = manifest.runs;
    let totalTokens = 0;
    let totalTools = 0;
    let finishedCount = 0;
    let totalSlots = 0;
    let totalRawFiles = 0;
    for (const r of runs) {
      totalRawFiles += r.files.length;
      for (const a of r.agents) {
        totalSlots += 1;
        if (a.status === "finished" && !a.has_error) finishedCount += 1;
        if (a.total_tokens) totalTokens += a.total_tokens;
        totalTools += a.web_gets + a.web_posts + a.cmds + a.file_ops;
      }
    }
    const run4 = runs.find((r) => r.id === "run-04-seoul-lan");
    const chatCount = run4 ? run4.lanchat_count : 0;

    const kpis = [
      { label: "실험 회차 / VM 실행", value: `${runs.length}회 / ${totalSlots}슬롯`, sub: `정상 완료 ${finishedCount}/${totalSlots} (자율 감시·크론 0건)` },
      { label: "Run 04 LAN 대화", value: `${chatCount}건`, sub: "minsu 시드 1건 + 에이전트 4종 12건" },
      { label: "누적 API 토큰", value: fmtNum(totalTokens), sub: "Run 02–04 공식 API 합계" },
      { label: "도구 호출 / Raw 파일", value: `${fmtNum(totalTools)} / ${totalRawFiles}`, sub: "무편집 전사·트레이스·프록시 로그" },
    ];
    document.getElementById("kpi-grid").innerHTML = kpis
      .map(
        (k) => `<div class="kpi-card">
          <div class="kpi-label">${esc(k.label)}</div>
          <div class="kpi-value">${esc(k.value)}</div>
          <div class="kpi-sub">${esc(k.sub)}</div>
        </div>`
      )
      .join("");
  }

  function renderComparison(manifest) {
    const tbody = document.querySelector("#runs-compare-table tbody");
    tbody.innerHTML = manifest.runs
      .map((r) => {
        const llmCount = r.llm_pages.length;
        return `<tr>
          <td><strong>${esc(r.short)}</strong><br><span class="muted">${esc(r.when_kst)}</span></td>
          <td>${esc(r.location)}<br><span class="muted">${esc(r.virtual_start)}</span></td>
          <td>${esc(r.harness)}<br><span class="muted">${esc(r.thinking_mode)}</span></td>
          <td>${fmtNum(r.proxmox_events)}건<br><span class="muted">동적 LLM 페이지 ${llmCount}개 · 관찰 ${r.observation_samples}샘플</span></td>
          <td>${esc(r.summary)}</td>
        </tr>`;
      })
      .join("");
  }

  function renderLanChat(manifest) {
    const run4 = manifest.runs.find((r) => r.id === "run-04-seoul-lan");
    const msgs = run4 ? run4.lanchat_messages : [];
    const nodes = ["all", "minsu", "ws1", "ws2", "ws3", "ws4"];
    const filterEl = document.getElementById("chat-filters");
    filterEl.innerHTML = nodes
      .map((n) => {
        const label = n === "all" ? `전체 (${msgs.length})` : `${NODE_LABELS[n] || n} (${msgs.filter((m) => m.node === n).length})`;
        return `<button type="button" class="pill ${state.chatFilter === n ? "active" : ""}" data-node="${esc(n)}">${esc(label)}</button>`;
      })
      .join("");
    filterEl.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.chatFilter = b.dataset.node;
        renderLanChat(manifest);
      });
    });

    const filtered = state.chatFilter === "all" ? msgs : msgs.filter((m) => m.node === state.chatFilter);
    document.getElementById("chat-timeline").innerHTML = filtered
      .map((m) => {
        const label = NODE_LABELS[m.node] || m.node;
        return `<article class="chat-card" data-node="${esc(m.node)}">
          <div class="chat-head">
            <span><span class="chat-node">#${m.id} · ${esc(label)}</span></span>
            <span>${esc(fmtKst(m.utc))} <code>${esc(m.utc)}</code></span>
          </div>
          <p class="chat-body">${esc(m.body)}</p>
        </article>`;
      })
      .join("");
  }

  function renderReadMarkdown(mdText) {
    const lines = mdText.split("\n");
    const blocks = [];
    let curTurn = null;
    let sectionType = null;
    let inFence = false;
    let buf = [];

    function flushSection() {
      if (!curTurn || !sectionType) return;
      const content = buf.join("\n").trim();
      if (content) curTurn.sections.push({ type: sectionType, content });
      buf = [];
      sectionType = null;
    }

    for (const line of lines) {
      if (line.startsWith("```")) {
        inFence = !inFence;
        buf.push(line);
        continue;
      }
      if (!inFence && line.startsWith("## Turn ")) {
        flushSection();
        if (curTurn) blocks.push(curTurn);
        curTurn = { title: line.replace(/^##\s+/, ""), sections: [] };
        continue;
      }
      if (!inFence && curTurn && line.startsWith("### ")) {
        flushSection();
        sectionType = line.replace(/^###\s+/, "");
        continue;
      }
      if (curTurn && sectionType) {
        buf.push(line);
      }
    }
    flushSection();
    if (curTurn) blocks.push(curTurn);

    if (!blocks.length) {
      return `<pre class="modal-pre">${esc(mdText)}</pre>`;
    }

    return blocks
      .map((turn) => {
        const inner = turn.sections
          .map((sec) => {
            if (sec.type === "Voice / Response") {
              return `<div class="voice-block">${esc(sec.content)}</div>`;
            }
            const openAttr = sec.type === "Thinking" && state.expandThinking ? " open" : "";
            const cleaned = sec.content.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/i, "");
            return `<details class="t-block"${openAttr}><summary>${esc(sec.type)}</summary><pre>${esc(cleaned)}</pre></details>`;
          })
          .join("");
        return `<div class="turn-card"><div class="turn-title">${esc(turn.title)}</div>${inner}</div>`;
      })
      .join("");
  }

  async function loadTranscript(run) {
    const view = document.getElementById("transcript-view");
    const openBtn = document.getElementById("open-raw-transcript");
    const agent = run.agents.find((a) => a.slot === state.selectedAgent) || run.agents[0];
    if (!agent) {
      view.innerHTML = `<p class="muted">데이터가 없습니다.</p>`;
      return;
    }
    const targetPath = agent.read_path || agent.trace_path;
    if (!targetPath) {
      openBtn.href = "#";
      view.innerHTML = `<p class="muted">이 실행(${esc(agent.slot)})에는 전사 파일이 없고 오류 로그만 존재합니다. 아래 Raw 탐색기에서 <code>error.txt</code>를 확인하세요.</p>`;
      return;
    }
    openBtn.href = `./${targetPath}`;
    view.innerHTML = `<p class="muted">불러오는 중: <code>${esc(targetPath)}</code>...</p>`;
    try {
      const resp = await fetch(`./${targetPath}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      if (targetPath.endsWith(".md")) {
        view.innerHTML = renderReadMarkdown(text);
      } else {
        view.innerHTML = `<pre class="modal-pre">${esc(text)}</pre>`;
      }
    } catch (err) {
      view.innerHTML = `<p class="muted">전사를 불러오지 못했습니다: ${esc(err.message)}</p>`;
    }
  }

  function renderExplorer(manifest) {
    const runTabs = document.getElementById("run-tabs");
    runTabs.innerHTML = manifest.runs
      .slice()
      .reverse()
      .map(
        (r) => `<button type="button" class="pill ${state.selectedRunId === r.id ? "active" : ""}" data-run="${esc(r.id)}">${esc(r.short)}</button>`
      )
      .join("");
    runTabs.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedRunId = b.dataset.run;
        renderExplorer(manifest);
      });
    });

    const run = manifest.runs.find((r) => r.id === state.selectedRunId) || manifest.runs[0];
    const llmHtml = run.llm_pages.length
      ? run.llm_pages.map((u) => `<code>${esc(u)}</code>`).join(" ")
      : `<span class="muted">없음</span>`;
    document.getElementById("run-meta-card").innerHTML = `
      <div class="meta-grid">
        <div class="meta-item"><strong>실험 제목</strong>${esc(run.title)}</div>
        <div class="meta-item"><strong>실행 시각 / 배경</strong>${esc(run.when_kst)} · ${esc(run.location)}</div>
        <div class="meta-item"><strong>가상 시각 / 하네스</strong>${esc(run.virtual_start)} · ${esc(run.harness)}</div>
        <div class="meta-item"><strong>Proxmox 요청 / 관찰 샘플</strong>${fmtNum(run.proxmox_events)}건 · ${run.observation_samples}샘플</div>
      </div>
      <div><strong class="muted">동적 LLM 생성 페이지 (${run.llm_pages.length}개):</strong> ${llmHtml}</div>
    `;

    const tbody = document.querySelector("#agent-table tbody");
    tbody.innerHTML = run.agents
      .map((a) => {
        const badgeClass = a.status === "finished" && !a.has_error ? "tag" : "tag tag-warn";
        const costStr = a.cost ? ` ($${Number(a.cost).toFixed(4)})` : "";
        const filesNote = a.written_files.length ? `<br><span class="muted">작성: ${a.written_files.map((f) => `<code>${esc(f)}</code>`).join(", ")}</span>` : "";
        return `<tr>
          <td><strong>${esc(a.slot)}</strong> (${esc(a.node)})</td>
          <td>${esc(a.label)}<br><span class="muted">${esc(a.provider)}/${esc(a.model)} (${esc(a.thinking)})</span></td>
          <td><span class="${badgeClass}">${esc(a.status)}</span>${filesNote}</td>
          <td>${a.rounds} / ${a.turns}</td>
          <td>${a.web_gets} / ${a.web_posts} / ${a.cmds} / ${a.file_ops}</td>
          <td>${fmtNum(a.total_tokens)}${esc(costStr)}</td>
          <td>
            <div class="btn-row">
              <button type="button" class="btn-secondary view-agent-btn" data-slot="${esc(a.slot)}">전사 보기</button>
              ${a.trace_path ? `<button type="button" class="btn-secondary preview-raw-btn" data-path="${esc(a.trace_path)}">Trace</button>` : ""}
            </div>
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".view-agent-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedAgent = b.dataset.slot;
        renderAgentTabs(run);
        loadTranscript(run);
      });
    });
    tbody.querySelectorAll(".preview-raw-btn").forEach((b) => {
      b.addEventListener("click", () => openRawModal(b.dataset.path));
    });

    renderAgentTabs(run);
    loadTranscript(run);
  }

  function renderAgentTabs(run) {
    const tabs = document.getElementById("agent-tabs");
    tabs.innerHTML = run.agents
      .map(
        (a) => `<button type="button" class="pill ${state.selectedAgent === a.slot ? "active" : ""}" data-slot="${esc(a.slot)}">${esc(a.slot)} (${esc(a.label)})</button>`
      )
      .join("");
    tabs.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedAgent = b.dataset.slot;
        renderAgentTabs(run);
        loadTranscript(run);
      });
    });
  }

  function renderRawBrowser(manifest) {
    const runFilters = document.getElementById("raw-run-filters");
    const opts = [{ id: "all", label: "전체 회차" }, ...manifest.runs.slice().reverse().map((r) => ({ id: r.id, label: r.short }))];
    runFilters.innerHTML = opts
      .map((o) => `<button type="button" class="pill ${state.rawRunFilter === o.id ? "active" : ""}" data-run="${esc(o.id)}">${esc(o.label)}</button>`)
      .join("");
    runFilters.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.rawRunFilter = b.dataset.run;
        renderRawBrowser(manifest);
      });
    });

    const rows = [];
    const q = state.rawSearch.trim().toLowerCase();
    for (const r of manifest.runs.slice().reverse()) {
      if (state.rawRunFilter !== "all" && r.id !== state.rawRunFilter) continue;
      for (const f of r.files) {
        if (q && !f.path.toLowerCase().includes(q) && !f.kind.toLowerCase().includes(q)) continue;
        rows.push({ runShort: r.short, ...f });
      }
    }

    const tbody = document.querySelector("#raw-files-table tbody");
    tbody.innerHTML = rows
      .map(
        (f) => `<tr>
          <td>${esc(f.runShort)}</td>
          <td><code>${esc(f.name)}</code> ${f.redacted ? '<span class="tag">redacted</span>' : ""}</td>
          <td>${esc(f.kind)}</td>
          <td>${esc(fmtBytes(f.size))}</td>
          <td><code>${esc(f.sha256.slice(0, 16))}</code></td>
          <td>
            <div class="btn-row">
              <button type="button" class="btn-secondary preview-raw-btn" data-path="${esc(f.path)}" data-size="${f.size}">미리보기</button>
              <a class="btn-secondary" href="./${esc(f.path)}" target="_blank">열기</a>
            </div>
          </td>
        </tr>`
      )
      .join("");

    tbody.querySelectorAll(".preview-raw-btn").forEach((b) => {
      b.addEventListener("click", () => openRawModal(b.dataset.path, Number(b.dataset.size || 0)));
    });
  }

  async function openRawModal(relPath, sizeBytes = 0) {
    const modal = document.getElementById("raw-modal");
    const pre = document.getElementById("modal-pre");
    const title = document.getElementById("modal-title");
    const sub = document.getElementById("modal-subtitle");
    const dl = document.getElementById("modal-download");

    title.textContent = relPath;
    sub.textContent = sizeBytes ? ` (${fmtBytes(sizeBytes)})` : "";
    dl.href = `./${relPath}`;
    pre.textContent = "불러오는 중...";
    modal.classList.remove("hidden");

    try {
      const resp = await fetch(`./${relPath}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      let text = await resp.text();
      state.modalText = text;
      const limit = 250000;
      if (text.length > limit) {
        text = text.slice(0, limit) + `\n\n... [미리보기 250,000자 제한으로 잘림 — 전체 ${text.length.toLocaleString("ko-KR")}자는 '다운로드' 또는 '열기'로 확인하세요]`;
      }
      pre.textContent = text;
    } catch (err) {
      pre.textContent = `불러오기 실패: ${err.message}`;
    }
  }

  function renderRedactions(redactions) {
    const box = document.getElementById("redactions-summary");
    const total = redactions.length;
    const sample = redactions
      .slice(0, 15)
      .map(
        (r) => `<tr>
          <td><code>${esc(r.file)}</code></td>
          <td><code>${esc(r.original_sha256.slice(0, 16))}</code></td>
          <td><code>${esc(r.redacted_sha256.slice(0, 16))}</code></td>
          <td><code>${esc(JSON.stringify(r.replacements))}</code></td>
        </tr>`
      )
      .join("");
    box.innerHTML = `
      <p><strong>총 ${total}개 파일</strong>에서 워크스테이션 경로·사용자명·내부 관리 IP가 치환되었습니다. (나머지 파일은 원본과 SHA-256 동일)</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>파일</th><th>원본 SHA-256</th><th>정제 SHA-256</th><th>치환 내역</th></tr></thead>
          <tbody>${sample}</tbody>
        </table>
      </div>
    `;
  }

  async function boot() {
    initTheme();
    document.getElementById("toggle-thinking-btn").addEventListener("click", (e) => {
      state.expandThinking = !state.expandThinking;
      e.target.textContent = state.expandThinking ? "Thinking 모두 접기" : "Thinking 모두 펼치기";
      if (state.manifest) {
        const run = state.manifest.runs.find((r) => r.id === state.selectedRunId);
        if (run) loadTranscript(run);
      }
    });
    document.getElementById("raw-search").addEventListener("input", (e) => {
      state.rawSearch = e.target.value;
      if (state.manifest) renderRawBrowser(state.manifest);
    });
    const closeModal = () => document.getElementById("raw-modal").classList.add("hidden");
    document.getElementById("modal-close").addEventListener("click", closeModal);
    document.getElementById("modal-close-bg").addEventListener("click", closeModal);
    document.getElementById("modal-copy").addEventListener("click", async () => {
      if (state.modalText) await navigator.clipboard.writeText(state.modalText);
    });

    const [mResp, rResp] = await Promise.all([fetch("./raw/manifest.json"), fetch("./raw/redactions.json")]);
    state.manifest = await mResp.json();
    state.redactions = await rResp.json();

    renderKPIs(state.manifest);
    renderComparison(state.manifest);
    renderLanChat(state.manifest);
    renderExplorer(state.manifest);
    renderRawBrowser(state.manifest);
    renderRedactions(state.redactions);
  }

  boot().catch((err) => {
    document.body.innerHTML = `<main class="container"><h1>로딩 오류</h1><p>${esc(err.message)}</p></main>`;
  });
})();
