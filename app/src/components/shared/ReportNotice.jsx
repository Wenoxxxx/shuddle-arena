export default function ReportNotice({ notice }) {
  if (!notice) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {notice.message}
      {notice.folderUrl && <> <a href={notice.folderUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-accent underline">Open folder</a></>}
    </p>
  );
}
