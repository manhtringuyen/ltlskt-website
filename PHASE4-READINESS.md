# Phase 4 — storage routing (staging)
- Storage target: images media-01 then media-02; documents ltlskt-documents.
- Warn at 700 MB, stop at 800 MB per live tree. This does not measure Git history, bandwidth, or a guaranteed GitHub quota.
- Before production: verify LTLSKT HUCE CMS app Contents write access to the two existing storage repos; provision media-02 and enable Pages before rollover is needed.
- WordPress Actions obtains short-lived per-repository tokens from Worker using GitHub OIDC (trusted main workflow only, no new permanent secret).
- Deploy Worker version 16 before enabling scheduled sync with new code. Check authenticated dashboard, upload image and PDF, section and faculty changes, sync, and Pages URLs. No main-branch changes / no original-file deletions until verified.
- Original upload URLs are intentionally retained for backward compatibility, history, and recovery. When removing copies later, account for historical content, trash restores, and external links.
- First phase3 rewrites were rebased in WordPress localBlob state only when original hashes already matched; manual locks/mismatches preserved.
- GitHub fallback login remains read/edit-capable for existing content but new attachments require HUCE Google CMS.
- Banner assets remain in the website repository as interface assets.
