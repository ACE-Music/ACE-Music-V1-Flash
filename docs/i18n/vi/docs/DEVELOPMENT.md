<a id="development"></a>

# Phát triển

[English](../../../DEVELOPMENT.md) · [简体中文](../../zh/docs/DEVELOPMENT.md) · [日本語](../../ja/docs/DEVELOPMENT.md) · [한국어](../../ko/docs/DEVELOPMENT.md) · Tiếng Việt

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/processes-dark.svg">
  <img src="../../../images/processes-light.svg" alt="Các điểm vào trao đổi với dịch vụ Rust, dịch vụ này điều khiển một trình thực thi Python và hai worker mô hình" width="100%">
</picture>

<p align="center"><sub>Mọi điểm vào đều trao đổi với dịch vụ Rust, dịch vụ này điều khiển một trình thực thi Python cùng hai worker mô hình của nó.</sub></p>

```sh
git clone https://github.com/ACE-Music/ACE-Music-V1-Flash.git && cd ACE-Music-V1-Flash
uv sync --extra mlx                        # Apple silicon; other machines: docs/INSTALL.md
cargo build --release --locked             # the acemusic program, Rust 1.89 or later
cargo test --locked && uv run --locked --with pytest python -m pytest -q
```

| Thư mục | Chứa gì |
| --- | --- |
| `src/crates/acemusic/` | chương trình `acemusic`: dòng lệnh, dịch vụ, hàng đợi, thư viện |
| `acemusic/` | trình thực thi Python, các giai đoạn của mô hình ngôn ngữ và ba backend |
| `src/cpp/` | backend C++ trên llama.cpp và ggml, cùng các công cụ chuyển đổi mô hình của nó |
| `src/web/`, `src/desktop/` | trang web, và ứng dụng desktop hiển thị trang đó |
| `skills/acemusic/` | skill cho agent cùng tài liệu tham chiếu về lệnh, dịch vụ và HTTP |
| `src/tests/`, `src/tools/` | kiểm thử Python (`src/tests/cli/` chạy chương trình đã build), công cụ hỗ trợ build và CI |

[CONTRIBUTING.md](../../../../.github/CONTRIBUTING.md) trình bày các bước kiểm tra và pull request, [AGENTS.md](../../../../AGENTS.md) là bản đồ dành cho coding agent, còn [giao thức trình thực thi](ENGINE_PROTOCOL.md) và [hướng dẫn backend](../acemusic/backend/README.md) mô tả hai giao diện nội bộ.
