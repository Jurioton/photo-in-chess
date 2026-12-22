package com.jurioton.photoinchess;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;

/** Lets another app read one file that was shared with it, and the page read a converted photo. */
public class CacheFiles extends ContentProvider {
    private static File folder(Context c) { return new File(c.getCacheDir(), "files"); }

    /** An empty file with this name. */
    static File create(Context c, String name) throws IOException {
        File dir = new File(folder(c), UUID.randomUUID().toString());
        if (!dir.mkdirs()) throw new IOException("No space for " + name);
        return new File(dir, name);
    }

    static Uri uriOf(Context c, File f) {
        return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".files")
            .appendPath(f.getParentFile().getName()).appendPath(f.getName()).build();
    }

    static void clear(Context c) {
        File[] dirs = folder(c).listFiles();
        if (dirs != null) for (File d : dirs) {
            File[] files = d.listFiles();
            if (files != null) for (File f : files) f.delete();
            d.delete();
        }
    }

    private File fileOf(Uri uri) throws FileNotFoundException {
        try {
            File f = new File(folder(getContext()), uri.getPath()).getCanonicalFile();
            if (f.getPath().startsWith(folder(getContext()).getCanonicalPath() + File.separator) && f.isFile()) return f;
        } catch (IOException e) { /* handled below */ }
        throw new FileNotFoundException(uri.toString());
    }

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read only");
        return ParcelFileDescriptor.open(fileOf(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public String getType(Uri uri) {
        String p = String.valueOf(uri.getPath());
        return p.endsWith(".zip") ? "application/zip" : p.endsWith(".jpg") ? "image/jpeg" : "image/png";
    }

    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        if (columns == null) columns = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor c = new MatrixCursor(columns);
        try {
            File f = fileOf(uri);
            MatrixCursor.RowBuilder row = c.newRow();
            for (String name : columns) row.add(OpenableColumns.DISPLAY_NAME.equals(name) ? f.getName() : OpenableColumns.SIZE.equals(name) ? (Object) f.length() : null);
        } catch (FileNotFoundException e) { /* no row */ }
        return c;
    }

    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
}
