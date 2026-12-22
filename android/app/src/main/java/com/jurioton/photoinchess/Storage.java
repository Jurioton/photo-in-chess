package com.jurioton.photoinchess;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ColorSpace;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Saves to the phone's Download and Pictures folders, and reads the folders and photos the user picks. */
final class Storage {
    static final String HOME = "Photo in chess games";
    private static final long MOST_BYTES = 200L << 20;   // far above any real folder of parts or games
    private final Context context;
    private final ContentResolver resolver;

    Storage(Context c) { context = c; resolver = c.getContentResolver(); }

    // ---- Saving ----

    /** Saves the files of a .zip as a new folder in Download, and returns the name the folder got. */
    String saveFolder(String name, byte[] zip) throws IOException {
        for (int n = 1; n < 1000; n++) {
            String title = n == 1 ? name : name + " (" + n + ")";
            if (writeFolder(title, zip)) return title;
        }
        throw new IOException("There are too many folders called " + name);
    }

    /** False if the folder is already in use. An earlier folder is never written over or added to. */
    private boolean writeFolder(String title, byte[] zip) throws IOException {
        String path = Environment.DIRECTORY_DOWNLOADS + "/" + HOME + "/" + title;
        if (new File(Environment.getExternalStorageDirectory(), path).exists()) return false;
        List<Uri> done = new ArrayList<>();
        boolean finished = false;
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                String file = e.getName().substring(e.getName().lastIndexOf('/') + 1);
                Uri uri = write(MediaStore.Downloads.EXTERNAL_CONTENT_URI, path, file, "application/octet-stream", readAll(in));
                done.add(uri);
                // Android renames a file whose name is taken, which means that this folder was not new.
                if (!file.equals(nameOf(uri))) return false;
            }
            finished = true;
            return true;
        } finally {
            if (!finished) for (Uri uri : done) resolver.delete(uri, null, null);
        }
    }

    /** Saves a photo in Pictures. */
    void savePhoto(String name, byte[] png) throws IOException {
        write(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_PICTURES + "/" + HOME, name, "image/png", png);
    }

    private Uri write(Uri collection, String path, String name, String type, byte[] bytes) throws IOException {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, type);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, path);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(collection, v);
        if (uri == null) throw new IOException("Android did not make the file " + name);
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("Android did not open the file " + name);
                out.write(bytes);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(uri, ready, null, null);
        } catch (IOException | RuntimeException e) {
            resolver.delete(uri, null, null);
            throw e;
        }
        return uri;
    }

    // ---- Reading ----

    /** Where the folder picker starts: the folder that games are saved in. */
    static Uri home() {
        return DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + Environment.DIRECTORY_DOWNLOADS + "/" + HOME);
    }

    /** The .png and .pgn files in a folder the user picked, as a .zip for the page. */
    byte[] readFolder(Uri tree) throws IOException {
        String id = DocumentsContract.getTreeDocumentId(tree);
        String name = nameOf(DocumentsContract.buildDocumentUriUsingTree(tree, id));
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.setMethod(ZipOutputStream.STORED);
            addFolder(tree, id, name == null ? "photo" : name.replace('/', ' '), 0, bytes, zip);
        }
        return bytes.toByteArray();
    }

    private void addFolder(Uri tree, String id, String path, int depth, ByteArrayOutputStream size, ZipOutputStream zip) throws IOException {
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        List<String[]> items = new ArrayList<>();
        try (Cursor c = resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), columns, null, null, null)) {
            if (c == null) throw new IOException("That folder can’t be read.");
            while (c.moveToNext()) items.add(new String[] { c.getString(0), c.getString(1), c.getString(2) });
        }
        for (String[] item : items) {
            if (item[1] == null) continue;
            String name = path + "/" + item[1].replace('/', ' '), lower = item[1].toLowerCase(Locale.ROOT);
            if (Document.MIME_TYPE_DIR.equals(item[2])) {
                if (depth < 2) addFolder(tree, item[0], name, depth + 1, size, zip);
            } else if (lower.endsWith(".png") || lower.endsWith(".pgn")) {
                byte[] b;
                try (InputStream in = resolver.openInputStream(DocumentsContract.buildDocumentUriUsingTree(tree, item[0]))) {
                    if (in == null) throw new IOException(item[1] + " can’t be read.");
                    b = readAll(in);
                }
                if (size.size() + b.length > MOST_BYTES) throw new IOException("That folder is too big. Choose one that holds only the 128 files.");
                CRC32 crc = new CRC32();
                crc.update(b);
                ZipEntry e = new ZipEntry(name);
                e.setSize(b.length);
                e.setCrc(crc.getValue());
                zip.putNextEntry(e);
                zip.write(b);
                zip.closeEntry();
            }
        }
    }

    /** Phones often save photos as HEIC, which the page can't open. Gives a JPG of those, and other files as they are. */
    Uri readable(Uri photo) throws IOException {
        String type = String.valueOf(resolver.getType(photo));
        if (!type.startsWith("image/hei")) return photo;
        Bitmap b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, photo), (decoder, info, source) -> {
            float k = Math.min(1, 4096f / Math.max(info.getSize().getWidth(), info.getSize().getHeight()));
            decoder.setTargetSize(Math.max(1, Math.round(info.getSize().getWidth() * k)), Math.max(1, Math.round(info.getSize().getHeight() * k)));
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
        String name = nameOf(photo);
        File f = CacheFiles.create(context, (name == null ? "photo" : name.replace('/', ' ').replaceAll("\\.[^.]*$", "")) + ".jpg");
        try (OutputStream out = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.JPEG, 98, out); }
        return CacheFiles.uriOf(context, f);
    }

    private String nameOf(Uri uri) {
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : null;
        }
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
        return out.toByteArray();
    }
}
