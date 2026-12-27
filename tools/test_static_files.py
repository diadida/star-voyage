"""Test actual byte reads without involving the network or OpenCV."""
from io import BytesIO
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from space_http import CHUNK_SIZE, audio_range, stream_slice


class CountedStream(BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.reads = []

    def read(self, length=-1):
        self.reads.append((self.tell(), length))
        return super().read(length)


class StaticFilesTests(unittest.TestCase):
    def test_small_seek_does_not_read_full_track(self):
        source = CountedStream(bytes(range(256)) * 22050)
        output = BytesIO()
        stream_slice(source, output, *audio_range('bytes=100-199', len(source.getbuffer())))
        self.assertEqual(source.reads, [(100, 100)])
        self.assertEqual(output.getvalue(), bytes(range(100, 200)))

    def test_full_transfer_has_bounded_reads(self):
        size = 2 * CHUNK_SIZE + 71
        source = CountedStream(bytes(size))
        output = BytesIO()
        stream_slice(source, output, 0, size)
        self.assertEqual([length for _, length in source.reads], [CHUNK_SIZE, CHUNK_SIZE, 71])
        self.assertEqual(output.getvalue(), source.getvalue())

    def test_ranges_and_boundaries(self):
        for header, interval in [('0-0', (0, 1)), ('8-', (8, 10)), ('-4', (6, 10)),
                                 ('7-19', (7, 10)), ('-11', (0, 10))]:
            self.assertEqual(audio_range('bytes=' + header, 10), interval)
        for invalid in ('bytes=10-', 'bytes=1-0', 'bytes=-0', 'bytes=-', 'bytes=0-1,3-4', 'items=1-2'):
            with self.assertRaises(ValueError):
                audio_range(invalid, 10)


if __name__ == '__main__':
    unittest.main()
