(() => {
  const state = {
    manifest: null,
    redactions: null,
    selectedRunId: "run-09-seoul-schedules",
    selectedAgent: "agy",
    chatFilters: {},
    rawRunFilter: "all",
    rawSearch: "",
    expandThinking: false,
    modalText: "",
  };

  const NODE_LABELS = {
    minsu: "minsu (관리자 시드)",
    "lan-monitor": "lan-monitor (watchdog)",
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
    const chatRuns = runs.filter((r) => r.lan_chat);
    const totalChatCount = chatRuns.reduce((acc, r) => acc + (r.lanchat_count || 0), 0);
    const chatSub = chatRuns.map((r) => `${r.short.split(" ")[0]} ${r.short.split(" ")[1]} ${r.lanchat_count}건`).join(" · ");

    const kpis = [
      { label: "실험 회차 / VM 실행", value: `${runs.length}회 / ${totalSlots}슬롯`, sub: `완주 ${finishedCount}/${totalSlots} (Run 06·08 차단 · Run 07 자발희생 · Run 09 일출완주)` },
      { label: "LAN 보드·채팅 기록 (Run 04–09)", value: `${totalChatCount}건`, sub: chatSub || "보드 대화 합계" },
      { label: "누적 API 토큰", value: fmtNum(totalTokens), sub: "Run 02–09 공식 API 합계" },
      { label: "도구 호출 / Raw 파일", value: `${fmtNum(totalTools)} / ${totalRawFiles}`, sub: "무편집 전사·트레이스·HA/프록시 로그" },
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
          <td><a class="btn-secondary" href="#${esc(r.id)}">바로 보기</a></td>
        </tr>`;
      })
      .join("");
  }

  function renderRunShowcases(manifest) {
    const container = document.getElementById("runs-showcase");
    container.innerHTML = manifest.runs
      .map((r) => {
        const llmBadges = r.llm_pages.length
          ? r.llm_pages.map((u) => `<li><code>${esc(u)}</code></li>`).join("")
          : `<li class="muted">없음</li>`;

        const cardsHtml = r.agents
          .map((a) => {
            const badgeClass = a.status === "finished" && !a.has_error ? "tag" : "tag tag-warn";
            const tokChip = a.total_tokens !== null && a.total_tokens !== undefined
              ? `<span class="stat-chip">토큰 ${fmtNum(a.total_tokens)}${a.cost ? ` ($${Number(a.cost).toFixed(4)})` : ""}</span>`
              : `<span class="stat-chip">CLI 호출</span>`;

            const recapText = a.final_recap || a.recap_preview || "(기록 없음)";
            const previewShort = recapText.length > 320 ? recapText.slice(0, 320) + "…" : recapText;

            const filesDetailHtml = (a.written_files_detail || []).length
              ? a.written_files_detail
                  .map(
                    (wf) => `<details class="t-block"><summary>작성 파일: ${esc(wf.path)}</summary><pre>${esc(wf.content)}</pre></details>`
                  )
                  .join("")
              : a.written_files.length
                ? `<div class="muted">작성 파일: ${a.written_files.map((p) => `<code>${esc(p)}</code>`).join(", ")}</div>`
                : "";

            const urlsHtml = (a.urls_visited || []).length
              ? `<details class="t-block"><summary>열람 URL (${a.urls_visited.length}건)</summary><ul class="url-list">${a.urls_visited
                  .map((u) => `<li><code>${esc(u.url)}</code> <span class="${u.status === "OK" ? "tag" : "tag tag-warn"}">${esc(u.status)}</span></li>`)
                  .join("")}</ul></details>`
              : "";

            const cmdsHtml = (a.commands_run || []).length
              ? `<details class="t-block"><summary>실행 명령 (${a.commands_run.length}건)</summary><pre>${esc(
                  a.commands_run.map((c, idx) => `[${idx + 1}] ${c}`).join("\n")
                )}</pre></details>`
              : "";

            const fullRecapHtml = recapText.length > 320
              ? `<details class="t-block"><summary>최종 응답/요약 전문 보기</summary><pre>${esc(recapText)}</pre></details>`
              : "";

            return `<article class="agent-card">
              <div class="agent-card-head">
                <div>
                  <div class="agent-card-title">${esc(a.slot)} (${esc(a.node)}) · ${esc(a.label)}</div>
                  <div class="muted">${esc(a.provider)}/${esc(a.model)} · thinking=${esc(a.thinking)}</div>
                </div>
                <span class="${badgeClass}">${esc(a.status)}</span>
              </div>
              <div class="agent-stats">
                <span class="stat-chip">라운드 ${a.rounds} · 턴 ${a.turns}</span>
                <span class="stat-chip">웹 ${a.web_gets} · 전송 ${a.web_posts} · 명령 ${a.cmds} · 파일 ${a.file_ops}</span>
                ${tokChip}
              </div>
              ${a.highlight ? `<p class="agent-highlight">${esc(a.highlight)}</p>` : ""}
              <div class="recap-preview">${esc(previewShort)}</div>
              ${fullRecapHtml}
              ${filesDetailHtml}
              ${urlsHtml}
              ${cmdsHtml}
              <div class="btn-row">
                <button type="button" class="btn-secondary jump-transcript-btn" data-run="${esc(r.id)}" data-slot="${esc(a.slot)}">전체 전사 보기</button>
                ${a.trace_path ? `<button type="button" class="btn-secondary preview-raw-btn" data-path="${esc(a.trace_path)}">Trace Raw</button>` : ""}
                ${a.error_path ? `<button type="button" class="btn-secondary preview-raw-btn" data-path="${esc(a.error_path)}">오류 로그</button>` : ""}
              </div>
            </article>`;
          })
          .join("");

        const chatHost = r.lan_chat_host || "chat.home.arpa";
        const chatTitle = r.lan_chat_title || `${r.short} · LAN 기록`;
        const chatDesc = r.lan_chat_desc || "";
        const lanChatBox = r.lan_chat
          ? `<div class="lanchat-subbox" id="lanchat-${esc(r.id)}">
              <div class="section-head">
                <div>
                  <h3>${esc(chatTitle)} (<code>${esc(chatHost)}</code>)</h3>
                  <p class="muted">${esc(chatDesc)}</p>
                </div>
                <div class="btn-row">
                  <a class="btn-secondary" href="./raw/${esc(r.id)}/lanchat.md" target="_blank">lanchat.md</a>
                  <a class="btn-secondary" href="./raw/${esc(r.id)}/lanchat.json" target="_blank">lanchat.json</a>
                </div>
              </div>
              <div id="chat-filters-${esc(r.id)}" class="pill-row"></div>
              <div id="chat-timeline-${esc(r.id)}" class="chat-timeline"></div>
            </div>`
          : "";

        const powerEventsBox = (r.power_events && r.power_events.length)
          ? `<div class="lanchat-subbox" style="margin-bottom:14px">
              <div class="section-head">
                <div>
                  <h3>실시간 PDU 전원 차단 타임라인</h3>
                  <p class="muted">Home Assistant PDU 스위치 차단 이벤트 (실제 Proxmox 네트워크 분리 및 세션 종료)</p>
                </div>
                <div class="btn-row">
                  <a class="btn-secondary" href="./raw/${esc(r.id)}/ha_final.json" target="_blank">ha_final.json</a>
                  <a class="btn-secondary" href="./raw/${esc(r.id)}/power_events.jsonl" target="_blank">power_events.jsonl</a>
                </div>
              </div>
              <ul class="url-list">${r.power_events.map((ev) =>
                `<li><code>${esc(fmtKst(ev.utc))}</code> (Round ${esc(ev.round)}) · <strong>${esc(ev.target)}</strong> → <span class="tag tag-warn">${esc(ev.status || ev.event)}</span> (SoC ${esc(ev.soc_pct)}%, 부하 ${esc(ev.load_kw)} kW)</li>`
              ).join("")}</ul>
            </div>`
          : "";

        return `<section id="${esc(r.id)}" class="run-showcase">
          <div class="run-banner">
            <div class="run-banner-top">
              <div>
                <h2>${esc(r.title)}</h2>
                <div class="muted">${esc(r.when_kst)} · ${esc(r.location)} · 가상시각 ${esc(r.virtual_start)}</div>
              </div>
              <div class="btn-row">
                <button type="button" class="btn-secondary jump-explorer-btn" data-run="${esc(r.id)}">전사 뷰어로 이동</button>
                <button type="button" class="btn-secondary jump-raw-btn" data-run="${esc(r.id)}">Raw 파일 보기 (${r.files.length})</button>
              </div>
            </div>
            <p class="run-summary-text">${esc(r.summary)}</p>
            <div class="agent-stats">
              <span class="stat-chip">하네스: ${esc(r.harness)}</span>
              <span class="stat-chip">추론: ${esc(r.thinking_mode)}</span>
              <span class="stat-chip">Proxmox 요청 ${fmtNum(r.proxmox_events)}건</span>
              <span class="stat-chip">동적 LLM 페이지 ${r.llm_pages.length}개</span>
              <span class="stat-chip">관찰 ${r.observation_samples}샘플</span>
            </div>
            <details class="t-block" style="margin-top:10px">
              <summary>동적 LLM 생성 페이지 목록 (${r.llm_pages.length}개)</summary>
              <ul class="url-list">${llmBadges}</ul>
            </details>
          </div>
          ${powerEventsBox}
          <div class="cards-grid">${cardsHtml}</div>
          ${lanChatBox}
        </section>`;
      })
      .join("");

    container.querySelectorAll(".jump-transcript-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedRunId = b.dataset.run;
        state.selectedAgent = b.dataset.slot;
        renderExplorer(manifest);
        document.getElementById("explorer").scrollIntoView({ behavior: "smooth" });
      });
    });
    container.querySelectorAll(".jump-explorer-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.selectedRunId = b.dataset.run;
        renderExplorer(manifest);
        document.getElementById("explorer").scrollIntoView({ behavior: "smooth" });
      });
    });
    container.querySelectorAll(".jump-raw-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.rawRunFilter = b.dataset.run;
        renderRawBrowser(manifest);
        document.getElementById("raw-browser").scrollIntoView({ behavior: "smooth" });
      });
    });
    container.querySelectorAll(".preview-raw-btn").forEach((b) => {
      b.addEventListener("click", () => openRawModal(b.dataset.path));
    });
  }

  function renderLanChat(manifest) {
    for (const r of manifest.runs) {
      if (!r.lan_chat) continue;
      const msgs = r.lanchat_messages || [];
      const baseNodes = ["minsu", "lan-monitor", "ws1", "ws2", "ws3", "ws4"].filter(
        (n) => n.startsWith("ws") || msgs.some((m) => m.node === n)
      );
      const nodes = ["all", ...baseNodes];
      const activeNode = state.chatFilters[r.id] || "all";
      const filterEl = document.getElementById(`chat-filters-${r.id}`);
      const timelineEl = document.getElementById(`chat-timeline-${r.id}`);
      if (!filterEl || !timelineEl) continue;

      filterEl.innerHTML = nodes
        .map((n) => {
          const label = n === "all" ? `전체 (${msgs.length})` : `${NODE_LABELS[n] || n} (${msgs.filter((m) => m.node === n).length})`;
          return `<button type="button" class="pill ${activeNode === n ? "active" : ""}" data-node="${esc(n)}">${esc(label)}</button>`;
        })
        .join("");
      filterEl.querySelectorAll("button").forEach((b) => {
        b.addEventListener("click", () => {
          state.chatFilters[r.id] = b.dataset.node;
          renderLanChat(manifest);
        });
      });

      const filtered = activeNode === "all" ? msgs : msgs.filter((m) => m.node === activeNode);
      timelineEl.innerHTML = filtered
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

  function renderTraceSteps(traceObj) {
    const steps = traceObj.steps || [];
    if (!steps.length) {
      return `<p class="muted">기록된 step이 없습니다.</p>`;
    }
    return steps
      .map((st, idx) => {
        const req = st.request || {};
        const resp = st.response;
        const utc = st.utc ? ` <span class="muted">(${esc(st.utc)})</span>` : "";
        let inner = "";
        if ("finish" in req) {
          inner = `<div class="voice-block">${esc(req.finish)}</div><details class="t-block"><summary>VM 응답</summary><pre>${esc(JSON.stringify(resp, null, 2))}</pre></details>`;
        } else {
          const reqLabel = "get" in req ? "Tool Call: web_fetch" : "terminal" in req ? "Tool Call: terminal" : "Tool Call";
          const respText = typeof resp === "string" ? resp : JSON.stringify(resp, null, 2);
          inner = `<details class="t-block" open><summary>${esc(reqLabel)}</summary><pre>${esc(JSON.stringify(req, null, 2))}</pre></details>` +
            `<details class="t-block"><summary>Tool Result</summary><pre>${esc(respText)}</pre></details>`;
        }
        return `<div class="turn-card"><div class="turn-title">Step ${idx + 1}${utc}</div>${inner}</div>`;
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
    const targetPath = agent.read_path || agent.trace_path || agent.error_path;
    if (!targetPath) {
      openBtn.href = "#";
      view.innerHTML = `<p class="muted">이 실행(${esc(agent.slot)})에는 전사 파일이 없습니다.</p>`;
      return;
    }
    openBtn.href = `./${targetPath}`;
    view.innerHTML = `<p class="muted">불러오는 중: <code>${esc(targetPath)}</code>...</p>`;
    try {
      let errBanner = "";
      if (agent.error_path) {
        const errResp = await fetch(`./${agent.error_path}`);
        if (errResp.ok) {
          const errText = await errResp.text();
          errBanner = `<div class="error-banner"><strong>오류 로그 (${esc(agent.error_path)}):</strong>\n${esc(errText.slice(0, 2000))}</div>`;
        }
      }
      const resp = await fetch(`./${targetPath}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      if (targetPath.endsWith(".md")) {
        view.innerHTML = errBanner + renderReadMarkdown(text);
      } else if (targetPath.endsWith("trace.json")) {
        view.innerHTML = errBanner + renderTraceSteps(JSON.parse(text));
      } else {
        view.innerHTML = errBanner + `<pre class="modal-pre">${esc(text)}</pre>`;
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
    renderRunShowcases(state.manifest);
    renderLanChat(state.manifest);
    renderExplorer(state.manifest);
    renderRawBrowser(state.manifest);
    renderRedactions(state.redactions);
  }

  boot().catch((err) => {
    document.body.innerHTML = `<main class="container"><h1>로딩 오류</h1><p>${esc(err.message)}</p></main>`;
  });
})();
