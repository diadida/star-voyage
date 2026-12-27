"""Synthetic 2D landmarks. No camera or stored images are required."""
import json
import unittest

import numpy as np

from offline_hand import joints
from space_vision import GestureReader


def thumbs_up():
    return np.array([
        [210, 292], [224, 241], [243, 197], [248, 151], [250, 108],
        [295, 194], [337, 198], [326, 225], [283, 224],
        [305, 228], [339, 234], [322, 254], [280, 249],
        [305, 260], [333, 263], [319, 280], [276, 277],
        [297, 292], [323, 294], [311, 310], [272, 303],
    ], dtype=np.float32)


class ThumbTests(unittest.TestCase):
    def setUp(self):
        self.reader = GestureReader()

    def read(self, points, now=0.):
        signal, event = self.reader.read(points, (640, 480), now)
        self.assertIsNone(event)
        json.dumps(signal)
        return signal

    def test_left_and_right_thumb_at_different_distances(self):
        for scale in (.5, 1., 1.45):
            for mirror in (1, -1):
                points = (thumbs_up() - (265, 210)) * (scale * mirror, scale) + (320, 240)
                signal = self.read(points)
                self.assertTrue(signal['thumbs_up'])
                self.assertFalse(any(signal[k] for k in ('pinched', 'fist', 'open_palm', 'v_sign')))

    def test_fist_sideways_thumb_bent_thumb_and_cropped_thumb(self):
        points = thumbs_up()
        for joint, tip in [((271, 214), (289, 242)), ((201, 176), (150, 144)),
                           ((228, 118), (260, 127)), ((245, 100), (250, -3))]:
            points[3:5] = [joint, tip]
            signal = self.read(points)
            self.assertFalse(signal['thumbs_up'])
            self.assertTrue(signal['fist'])

    def test_extended_index_and_pinch_are_not_return_poses(self):
        points = thumbs_up()
        points[6:9] = [[338, 194], [367, 194], [390, 194]]
        self.assertFalse(self.read(points)['thumbs_up'])
        signal = self.read(joints(pinch=True))
        self.assertTrue(signal['pinched'])
        self.assertFalse(signal['thumbs_up'])

    def test_fast_downward_rotation_and_diagonal_motion(self):
        for dx in (0., .018, -.018):
            self.reader = GestureReader()
            for i in range(8):
                signal = self.read(joints(x=.45+i*dx, y=.12+i*.055), i*.065)
                self.assertTrue(signal['open_palm'])
                self.assertFalse(signal['thumbs_up'])
            self.assertIsNone(self.read(None, .54))


if __name__ == '__main__':
    unittest.main()
