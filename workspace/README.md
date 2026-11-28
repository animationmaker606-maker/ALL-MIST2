# AM workspace

The file tools (`fs_read`, `fs_list`, `fs_write`, `file_info`, `repo_analyze`, `image_info`, `video_info`, `run_command`) are confined to this folder.

- `repos/` holds external GitHub repositories cloned for inspection (via the Repository manager or `git clone` by hand).
- Everything here except this file is git-ignored.
- Override the location with `AM_WORKSPACE` in `.env`.
