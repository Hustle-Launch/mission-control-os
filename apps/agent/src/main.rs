//! Mission Control Local Agent — user-level daemon (ADR-0012/0013/0016/0004/0022)
//! Fetches Sites, streams results to Control Plane, cleans artifacts after runs.

mod crawl;

use clap::{Parser, Subcommand};
use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

const MAX_FINDINGS_BATCH: usize = 200;

#[derive(Parser)]
#[command(name = "mc-agent", about = "Mission Control Local Agent")]
struct Cli {
    #[command(subcommand)]
    cmd: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Run as foreground daemon (systemd --user / LaunchAgent wraps this)
    Daemon {
        #[arg(long, default_value = "http://127.0.0.1:5173")]
        control_plane: String,
        /// Convex site URL for agent HTTP routes (…convex.site)
        #[arg(long, env = "MC_CONVEX_SITE")]
        convex_site: Option<String>,
        #[arg(long, env = "MC_AGENT_SECRET", default_value = "")]
        agent_secret: String,
        #[arg(long, env = "MC_AGENCY_ID")]
        agency_id: Option<String>,
    },
    /// Heartbeat against Convex agent endpoint or Control Plane
    Heartbeat {
        #[arg(long, default_value = "http://127.0.0.1:5173")]
        control_plane: String,
        /// Convex site URL for agent HTTP routes (…convex.site)
        #[arg(long, env = "MC_CONVEX_SITE")]
        convex_site: Option<String>,
        #[arg(long, env = "MC_AGENT_SECRET", default_value = "")]
        agent_secret: String,
        #[arg(long, env = "MC_AGENCY_ID")]
        agency_id: Option<String>,
    },
    /// Print agent data dir
    Paths,
    /// Run a crawl job locally (ADR-0004) — streams findings JSON to stdout
    Crawl {
        #[arg(long)]
        origin: String,
        /// rendered | http_only | cwv (rendered + Playwright Core Web Vitals)
        #[arg(long, default_value = "rendered")]
        mode: String,
        #[arg(long, default_value_t = false)]
        ignore_robots: bool,
        #[arg(long, default_value_t = 25)]
        max_pages: usize,
        /// Run Playwright CWV pass (also implied by --mode cwv)
        #[arg(long, default_value_t = false)]
        cwv: bool,
    },
    /// Poll Convex agent HTTP for one job, crawl, stream findings, complete
    Poll {
        #[arg(long, env = "MC_CONVEX_SITE")]
        convex_site: String,
        #[arg(long, env = "MC_AGENT_SECRET", default_value = "")]
        agent_secret: String,
        #[arg(long, env = "MC_AGENCY_ID")]
        agency_id: Option<String>,
        #[arg(long, default_value_t = 25)]
        max_pages: usize,
    },
}

#[derive(Serialize, Deserialize, Default)]
struct AgentConfig {
    refresh_token: Option<String>,
    agency_id: Option<String>,
    #[serde(default)]
    control_plane: Option<String>,
    #[serde(default)]
    convex_site: Option<String>,
}

fn data_dir() -> PathBuf {
    ProjectDirs::from("com", "MissionControl", "Agent")
        .map(|p| p.data_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from(".mc-agent"))
}

fn load_config(d: &PathBuf) -> AgentConfig {
    let config_path = d.join("config.json");
    if config_path.exists() {
        fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    } else {
        AgentConfig::default()
    }
}

fn agent_headers(token: &str, agency_id: Option<&str>) -> reqwest::header::HeaderMap {
    let mut h = reqwest::header::HeaderMap::new();
    if !token.is_empty() {
        if let Ok(v) = reqwest::header::HeaderValue::from_str(&format!("Bearer {token}")) {
            h.insert(reqwest::header::AUTHORIZATION, v);
        }
    }
    if let Some(aid) = agency_id {
        if !aid.is_empty() {
            if let Ok(v) = reqwest::header::HeaderValue::from_str(aid) {
                h.insert("X-MC-Agency-Id", v);
            }
        }
    }
    h
}

async fn ensure_ok(
    res: reqwest::Response,
    label: &str,
) -> Result<reqwest::Response, Box<dyn std::error::Error>> {
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("{label} failed with HTTP {status}: {text}").into());
    }
    Ok(res)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt::init();
    let cli = Cli::parse();
    match cli.cmd {
        Commands::Paths => {
            let d = data_dir();
            println!("{}", d.display());
            let artifacts = d.join("artifacts");
            fs::create_dir_all(&artifacts)?;
            println!("artifacts: {}", artifacts.display());
        }
        Commands::Heartbeat {
            control_plane,
            convex_site,
            agent_secret,
            agency_id,
        } => {
            let d = data_dir();
            let config = load_config(&d);
            let resolved_agency_id = agency_id
                .filter(|s| !s.trim().is_empty())
                .or(config.agency_id.filter(|s| !s.trim().is_empty()));
            let site = convex_site
                .filter(|s| !s.trim().is_empty())
                .or(config.convex_site.filter(|s| !s.trim().is_empty()))
                .or_else(|| std::env::var("MC_CONVEX_SITE").ok().filter(|s| !s.trim().is_empty()))
                .unwrap_or_default();
            let token = if !agent_secret.trim().is_empty() {
                agent_secret
            } else if let Ok(env_secret) = std::env::var("MC_AGENT_SECRET") {
                if !env_secret.trim().is_empty() {
                    env_secret
                } else {
                    config.refresh_token.unwrap_or_default()
                }
            } else {
                config.refresh_token.unwrap_or_default()
            };
            let client = reqwest::Client::new();
            let (url, mut body) = if !site.is_empty() {
                (
                    format!("{}/agent/heartbeat", site.trim_end_matches('/')),
                    serde_json::json!({ "source": "cli" }),
                )
            } else {
                (
                    format!("{}/api/agent/heartbeat", control_plane.trim_end_matches('/')),
                    serde_json::json!({}),
                )
            };
            if let Some(ref aid) = resolved_agency_id {
                body.as_object_mut()
                    .unwrap()
                    .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
            }
            let res = client
                .post(&url)
                .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                .json(&body)
                .send()
                .await?;
            let res = ensure_ok(res, "heartbeat").await?;
            println!("{}", res.text().await?);
        }
        Commands::Crawl {
            origin,
            mode,
            ignore_robots,
            max_pages,
            cwv,
        } => {
            let d = data_dir();
            fs::create_dir_all(d.join("artifacts"))?;
            let opts = crawl::CrawlOptions {
                origin,
                mode,
                ignore_robots,
                max_pages,
                cwv,
            };
            let result = tokio::task::spawn_blocking(move || crawl::run_crawl(&d, &opts)).await??;
            println!("{}", serde_json::to_string_pretty(&result)?);
        }
        Commands::Poll {
            convex_site,
            agent_secret,
            agency_id,
            max_pages,
        } => {
            let d = data_dir();
            let config = load_config(&d);
            let resolved_agency_id = agency_id
                .filter(|s| !s.trim().is_empty())
                .or(config.agency_id.filter(|s| !s.trim().is_empty()));
            let token = if !agent_secret.trim().is_empty() {
                agent_secret
            } else if let Ok(env_secret) = std::env::var("MC_AGENT_SECRET") {
                if !env_secret.trim().is_empty() {
                    env_secret
                } else {
                    config.refresh_token.unwrap_or_default()
                }
            } else {
                config.refresh_token.unwrap_or_default()
            };
            if token.trim().is_empty() {
                return Err("Missing agent token (pass --agent-secret, MC_AGENT_SECRET, or pair config.json)".into());
            }

            let site = convex_site.trim_end_matches('/').to_string();
            let client = reqwest::Client::new();
            let jobs_url = format!("{site}/agent/jobs");
            let res = client
                .get(&jobs_url)
                .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                .send()
                .await?;
            let res = ensure_ok(res, "GET /agent/jobs").await?;
            let body: serde_json::Value = res.json().await?;
            let items = body
                .pointer("/data/items")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            if items.is_empty() {
                println!("{{\"ok\":true,\"jobs\":0}}");
                return Ok(());
            }
            let job = &items[0];
            let crawl_run_id = job
                .get("crawlRunId")
                .and_then(|v| v.as_str())
                .ok_or("missing crawlRunId")?
                .to_string();
            let origin = job
                .get("origin")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let mode = job
                .get("mode")
                .and_then(|v| v.as_str())
                .unwrap_or("rendered")
                .to_string();
            let ignore_robots = job
                .get("ignoreRobots")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);

            // Claim job
            let mut claim_body = serde_json::json!({ "crawlRunId": crawl_run_id });
            if let Some(ref aid) = resolved_agency_id {
                claim_body
                    .as_object_mut()
                    .unwrap()
                    .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
            }
            let claim_res = client
                .post(format!("{site}/agent/jobs/claim"))
                .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                .json(&claim_body)
                .send()
                .await?;
            ensure_ok(claim_res, "POST /agent/jobs/claim").await?;

            let cwv = mode == "cwv";
            let opts = crawl::CrawlOptions {
                origin,
                mode,
                ignore_robots,
                max_pages,
                cwv,
            };
            let result =
                tokio::task::spawn_blocking(move || crawl::run_crawl(&d, &opts)).await??;

            // Bulk stream findings in chunks of MAX_FINDINGS_BATCH (200)
            let findings_json: Vec<serde_json::Value> = result
                .findings
                .iter()
                .map(|f| {
                    let mut obj = serde_json::Map::new();
                    obj.insert("type".into(), serde_json::Value::String(f.r#type.clone()));
                    obj.insert(
                        "severity".into(),
                        serde_json::Value::String(f.severity.clone()),
                    );
                    obj.insert("url".into(), serde_json::Value::String(f.url.clone()));
                    if let Some(ref msg) = f.message {
                        obj.insert("message".into(), serde_json::Value::String(msg.clone()));
                    }
                    serde_json::Value::Object(obj)
                })
                .collect();
            for chunk in findings_json.chunks(MAX_FINDINGS_BATCH) {
                let mut findings_body = serde_json::json!({
                    "crawlRunId": crawl_run_id,
                    "findings": chunk,
                });
                if let Some(ref aid) = resolved_agency_id {
                    findings_body
                        .as_object_mut()
                        .unwrap()
                        .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
                }
                let f_res = client
                    .post(format!("{site}/agent/findings"))
                    .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                    .json(&findings_body)
                    .send()
                    .await?;
                ensure_ok(f_res, "POST /agent/findings").await?;
            }

            let pages = result.pages_retrieved;
            let broken = result.broken_links;
            let missing_alt = result.missing_alt;
            let dup = result.duplicate_titles;
            // Map Rust structure (snake) -> Convex (camel) for site graph (ADR-0008)
            let structure_json = result.structure.as_ref().map(|s| {
                serde_json::json!({
                    "origin": s.origin,
                    "maxDepth": s.max_depth,
                    "nodeCount": s.node_count,
                    "edgeCount": s.edge_count,
                    "nodes": s.nodes.iter().map(|n| {
                        let mut obj = serde_json::Map::new();
                        obj.insert("id".into(), serde_json::Value::String(n.id.clone()));
                        obj.insert("url".into(), serde_json::Value::String(n.url.clone()));
                        obj.insert("path".into(), serde_json::Value::String(n.path.clone()));
                        obj.insert("depth".into(), serde_json::json!(n.depth));
                        if let Some(ref title) = n.title {
                            obj.insert("title".into(), serde_json::Value::String(title.clone()));
                        }
                        if let Some(out_degree) = n.out_degree {
                            obj.insert("outDegree".into(), serde_json::json!(out_degree));
                        }
                        serde_json::Value::Object(obj)
                    }).collect::<Vec<_>>(),
                    "edges": s.edges.iter().map(|e| serde_json::json!({
                        "from": e.from,
                        "to": e.to,
                    })).collect::<Vec<_>>(),
                })
            });
            let mut complete_body = serde_json::json!({
                "crawlRunId": crawl_run_id,
                "metrics": {
                    "brokenLinks": broken,
                    "missingAlt": missing_alt,
                    "duplicatePercent": if pages > 0 { (dup as f64 / pages as f64) * 100.0 } else { 0.0 },
                    "pagesRetrieved": pages,
                }
            });
            if let Some(ref aid) = resolved_agency_id {
                complete_body
                    .as_object_mut()
                    .unwrap()
                    .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
            }
            if let Some(st) = structure_json {
                complete_body
                    .as_object_mut()
                    .unwrap()
                    .insert("structure".into(), st);
            }
            let complete_res = client
                .post(format!("{site}/agent/complete"))
                .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                .json(&complete_body)
                .send()
                .await?;
            ensure_ok(complete_res, "POST /agent/complete").await?;

            println!(
                "{}",
                serde_json::json!({
                    "ok": true,
                    "crawlRunId": crawl_run_id,
                    "pages": pages,
                    "findings": result.findings.len(),
                    "mode": result.mode_used,
                })
            );
        }
        Commands::Daemon {
            control_plane,
            convex_site,
            agent_secret,
            agency_id,
        } => {
            tracing::info!(%control_plane, "mc-agent daemon starting (user-level service)");
            let d = data_dir();
            fs::create_dir_all(d.join("artifacts"))?;
            let config_path = d.join("config.json");
            let config: AgentConfig = if config_path.exists() {
                serde_json::from_str(&fs::read_to_string(&config_path)?)?
            } else {
                tracing::warn!("no config.json — pair via Desktop Agent Token first");
                AgentConfig::default()
            };
            let resolved_agency_id = agency_id
                .filter(|s| !s.trim().is_empty())
                .or(config.agency_id.clone().filter(|s| !s.trim().is_empty()));
            let site = convex_site
                .filter(|s| !s.trim().is_empty())
                .or(config.convex_site.filter(|s| !s.trim().is_empty()))
                .or_else(|| std::env::var("MC_CONVEX_SITE").ok().filter(|s| !s.trim().is_empty()))
                .unwrap_or_default();
            let token = if !agent_secret.trim().is_empty() {
                agent_secret
            } else if let Ok(env_secret) = std::env::var("MC_AGENT_SECRET") {
                if !env_secret.trim().is_empty() {
                    env_secret
                } else {
                    config.refresh_token.clone().unwrap_or_default()
                }
            } else {
                config.refresh_token.clone().unwrap_or_default()
            };
            if token.trim().is_empty() {
                tracing::warn!("missing agent token (MC_AGENT_SECRET or refresh_token) — crawls will not authenticate");
            } else {
                tracing::info!(agency = ?resolved_agency_id, "agent credentials loaded");
            }
            let cp = control_plane.clone();
            let http_client = reqwest::Client::new();

            loop {
                if !site.is_empty() {
                    // Send heartbeat directly to Convex /agent/heartbeat
                    let hb_url = format!("{}/agent/heartbeat", site.trim_end_matches('/'));
                    let mut hb_body = serde_json::json!({
                        "source": "daemon",
                    });
                    if let Some(ref aid) = resolved_agency_id {
                        hb_body
                            .as_object_mut()
                            .unwrap()
                            .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
                    }
                    match http_client
                        .post(&hb_url)
                        .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                        .json(&hb_body)
                        .send()
                        .await
                    {
                        Ok(r) if r.status().is_success() => {
                            tracing::debug!(status = r.status().as_u16(), "convex heartbeat ok")
                        }
                        Ok(r) => tracing::warn!(status = r.status().as_u16(), "convex heartbeat rejected"),
                        Err(e) => tracing::warn!(error = %e, "convex heartbeat failed"),
                    }

                    // Poll Convex agent HTTP for work (pass secret via env, never argv)
                    let mut cmd = std::process::Command::new(std::env::current_exe()?);
                    cmd.args([
                        "poll",
                        "--convex-site",
                        &site,
                        "--max-pages",
                        "25",
                    ]);
                    cmd.env("MC_AGENT_SECRET", &token);
                    if let Some(ref aid) = resolved_agency_id {
                        cmd.args(["--agency-id", aid]);
                    }
                    match cmd.output() {
                        Ok(o) if o.status.success() => {
                            let text = String::from_utf8_lossy(&o.stdout);
                            if text.contains("\"jobs\":0") {
                                tracing::debug!("no crawl jobs");
                            } else {
                                tracing::info!(%text, "poll completed");
                            }
                        }
                        Ok(o) => {
                            tracing::warn!(
                                stderr = %String::from_utf8_lossy(&o.stderr),
                                "poll failed"
                            );
                        }
                        Err(e) => tracing::warn!(error = %e, "poll spawn failed"),
                    }
                } else {
                    let url = format!("{}/api/agent/heartbeat", cp.trim_end_matches('/'));
                    let mut hb_body = serde_json::json!({ "status": "idle" });
                    if let Some(ref aid) = resolved_agency_id {
                        hb_body
                            .as_object_mut()
                            .unwrap()
                            .insert("agencyId".into(), serde_json::Value::String(aid.clone()));
                    }
                    let req = http_client
                        .post(&url)
                        .headers(agent_headers(&token, resolved_agency_id.as_deref()))
                        .json(&hb_body);
                    match req.send().await {
                        Ok(r) if r.status().is_success() => {
                            tracing::debug!(status = r.status().as_u16(), "heartbeat ok")
                        }
                        Ok(r) => tracing::warn!(status = r.status().as_u16(), "heartbeat rejected"),
                        Err(e) => tracing::warn!(error = %e, "heartbeat failed"),
                    }
                }

                tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            }
        }
    }
    Ok(())
}
