# Road-practice drill (optional, preview only)

This isolated evaluator provides five feedback steps: release the parking brake before moving; signal then steer; stay under the configured exercise speed sign; check for a clear gap and do a controlled U-turn; stop and secure the vehicle. All weights, thresholds, timing and durations are coaching heuristics, not official thresholds. Output is a set of observations (demonstrated/revisit), not pass/fail licensing results. Distance and moving-time are approximate synthetic in-game summaries, never official DAT.

- [Bộ Xây dựng, 27/VBHN-BXD](https://moc.gov.vn/pl/pages/ChiTietVanBan.aspx?TypeVB=2&vID=701) consolidates driver training rules; [Bộ Xây dựng training annex](https://moc.gov.vn/Images/FileVanBan/BXD_14-2025-TT-BXD_30062025_Phuluc.pdf#page=55) describes DAT actual vehicle-session time/distance.
- [Bộ Công an, Thông tư 108/2026/TT-BCA](https://vanban.chinhphu.vn/?docid=218725&orggroupid=4&pageid=27160) applies from 1 July 2026; [official explanation](https://bocongan.gov.vn/bai-viet/thanh-hoa-nhung-chuyen-bien-tich-cuc-trong-cong-tac-sat-hach-cap-doi-giay-phep-lai-xe-sau-hon-01-thang-trien-khai-thong-tu-so-108-cua-bo-cong-an-1786073491) distinguishes retained road tests from the former computer-based simulation test.

The caller opts in by creating the evaluator and supplying validated monotonic telemetry plus the authored course checkpoint. A controls producer may emit the proposed strada:training-sample event and the route UI should annotate phaseId and safeGap. Do not infer a clear gap from camera mode or a key press alone: only an explicit practice observation under an authored scenario can count. No practice results are transferred or persisted. The optional module does not change the upstream game, traffic physics, private rooms, built assets, or production.

`node --test tests/road-drills.test.mjs`

