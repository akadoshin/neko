import SwiftUI

// Parse the curves exported by Tools/duo-art.mjs only once.
enum DuoInk {
    struct Layer {
        let color:Color
        let path:Path
        init(_ rgb:UInt32,_ data:String) {
            color=Color(red:Double(rgb>>16)/255,green:Double(rgb>>8&255)/255,blue:Double(rgb&255)/255)
            path=Path(data) ?? Path()
        }
    }
    static func sticker(_ r:DuoReaction) -> [Layer] {
        switch r {
        case .heart:heart
        case .laugh:laugh
        case .wow:wow
        case .cry:cry
        case .hug:hug
        case .fire:fire
        case .kiss:kiss
        case .blush:blush
        case .sleepy:sleepy
        case .nervous:nervous
        case .cool:cool
        case .dizzy:dizzy
        }
    }
    // STROKES
    static let duo = [
        Layer(0x191621, "8.78 81.47 m 13.09 60.08 25.37 28.93 32.65 23.64 c 35.76 21.38 39.82 24.78 q 48.08 30.68 58.94 43.44 63.94 52.5 c 77.82 51.94 91.75 56.91 q 99.3 49.83 115.5 40.44 125.18 37.38 c 129.95 36.3 131.04 41.07 q 133.82 52.54 136.87 79.69 134.22 102.25 c 137.28 111.93 135.38 118.07 q 114.33 117.49 l 133.21 126 l 131.46 131.24 128.06 135.3 q 109.65 129.63 l 121.69 140.73 l 108.79 152.48 85.84 158.04 61.62 154.2 c 36.51 150.23 18.05 139.02 8.66 122.83 c 23.54 115.99 l 4.28 115.69 l 2.16 111.68 2.25 105.26 q 21.94 102.86 l 2.64 97.04 l 3.92 88.97 8.78 81.47 q h"),
        Layer(0xFF7140, "12.08 82.18 m 16.16 61.93 27.8 32.43 34.68 27.43 c 37.64 25.28 41.48 28.5 q 49.3 34.1 59.58 46.17 64.31 54.76 c 77.46 54.23 90.64 58.93 q 97.8 52.23 113.14 43.34 122.31 40.43 c 126.82 39.41 127.85 43.92 q 130.48 54.79 133.38 80.5 130.86 101.87 c 133.76 111.04 131.97 116.85 q 112.03 116.3 l 129.91 124.36 l 128.26 129.32 125.04 133.16 q 107.6 127.79 l 119 138.3 l 106.79 149.43 85.05 154.69 62.12 151.06 c 38.34 147.29 20.86 136.69 11.97 121.35 c 26.06 114.87 l 7.82 114.6 l 5.81 110.8 5.9 104.72 q 24.54 102.44 l 6.26 96.94 l 7.47 89.29 12.08 82.18 q h"),
        Layer(0xFFF6E6, "54.07 64.46 m 53.93 81.85 57.23 88.47 71.98 94.29 c 56.16 95.26 50.97 100.53 45.86 116.27 c 45.02 99.59 41.72 92.97 26.97 87.15 c 42.79 86.18 47.98 80.91 54.07 64.46 c h"),
        Layer(0x191621, "80.25 102.56 m 85.67 90.36 99.48 85.58 111.01 95.24 c 115.57 99.45 111.77 101.46 q 99.17 98.59 90.85 101.63 83.11 106.5 c 76.63 108.95 80.25 102.56 q h 61.83 114.44 m 60.66 110.78 64.91 111.45 q 70.14 111.41 75.1 113.06 q 79.22 114.59 76.13 117.58 q 70.09 122.72 l 67.14 124.86 65.13 121.06 q h"),
        Layer(0x191621, "121.64 101.36 m 119.13 79.69 121.19 46.26 126.48 38.98 c 128.74 35.87 133.65 37.85 q 143.33 40.91 157.6 49.69 165.15 56.77 c 178.18 51.94 192.96 52.36 q 197.96 43.3 210.46 29.36 218.72 23.46 c 222.92 20.96 225.43 25.16 q 231.62 35.21 242.91 60.08 247.36 82.36 c 253.27 90.62 253.36 97.04 q 233.16 103 l 253.75 105.26 l 253.7 110.78 251.72 115.69 q 232.46 115.99 l 247.34 122.83 l 238.71 137.99 218.59 150.37 194.38 154.2 c 169.26 158.18 148.25 153.23 134.31 140.73 c 146.35 129.63 l 127.94 135.3 l 124.68 132.14 122.79 126 q 140.77 117.63 l 120.62 118.07 l 119.34 110 121.64 101.36 q h"),
        Layer(0xFFF6E6, "125 101.02 m 122.62 80.5 124.58 48.84 129.58 41.96 c 131.72 39 136.38 40.88 q 145.54 43.78 159.05 52.09 166.2 58.79 c 178.54 54.23 192.54 54.62 q 197.27 46.04 209.11 32.84 216.93 27.25 c 220.91 24.88 223.28 28.86 q 229.15 38.38 239.84 61.93 244.06 83.03 c 249.65 90.86 249.74 96.94 q 230.61 102.58 l 250.1 104.72 l 250.06 109.95 248.18 114.6 q 229.94 114.87 l 244.03 121.35 l 235.85 135.71 216.81 147.43 193.88 151.06 c 170.1 154.83 150.2 150.14 137 138.3 c 148.4 127.79 l 130.96 133.16 l 127.88 130.17 126.09 124.36 q 143.12 116.44 l 124.03 116.85 l 122.82 109.2 125 101.02 q h"),
        Layer(0x191621, "196.13 99.33 m 197.51 86.05 209.18 77.24 223.13 82.87 c 228.77 85.46 225.77 88.54 q 212.9 89.71 205.92 95.17 200.07 102.19 c 194.66 106.53 196.13 99.33 q h 175.75 102.56 m 170.33 90.36 156.52 85.58 144.99 95.24 c 140.43 99.45 144.23 101.46 q 156.83 98.59 165.15 101.63 172.89 106.5 c 179.37 108.95 175.75 102.56 q h 182.28 116.33 m 180.05 113.2 184.29 112.53 q 189.25 110.87 194.49 110.91 q 198.87 111.09 196.86 114.89 q 192.7 121.64 l 190.56 124.59 187.47 121.6 q h"),
        Layer(0xFF7192, "141.86 114.02 m 146.96 113.21 l 146.03 123.81 l 140.93 124.62 l h 150.36 112.68 m 155.46 111.87 l 154.52 122.47 l 149.42 123.27 l h 231.9 99.76 m 226.81 100.57 l 230.97 110.36 l 236.06 109.55 l h 223.41 101.11 m 218.31 101.91 l 222.47 111.7 l 227.57 110.9 l h"),
        Layer(0xFF7192, "125.34 52.34 m 112.9 40.05 101.18 29.67 102.52 17 c 104.04 2.52 121.8 -1.1 129.43 13.42 c 140.81 0.9 156.43 8.94 155.01 22.52 c 153.77 34.28 141.96 42.19 125.34 52.34 c h"),
        Layer(0xFFF6E6, "149.81 13.81 m 151.54 20.05 153.41 22.07 159.28 22.64 c 153.72 24.62 152.4 27.03 152.19 33.19 c 150.18 27.31 148.32 25.28 142.45 24.71 c 148.01 22.74 149.32 20.32 149.81 13.81 c h"),
        Layer(0xFF7140, "87.42 9.39 m 87.3 14.25 88.19 16.11 92.28 17.81 c 87.86 18 86.38 19.45 84.88 23.81 c 84.73 19.15 83.84 17.29 79.75 15.6 c 84.17 15.4 85.65 13.96 87.42 9.39 c h")
    ]
    static let heart = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFF99AF, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0xA2124D, "53.18 99.71 m 38.69 91.79 25.33 85.41 23.24 73.56 c 20.85 60 36.05 52.09 46.76 63.3 c 53.84 48.95 70.13 52.19 72.37 64.89 c 74.31 75.9 65.64 86.17 53.18 99.71 c h 106.82 99.71 m 121.31 91.79 134.67 85.41 136.76 73.56 c 139.15 60 123.95 52.09 113.24 63.3 c 106.16 48.95 89.87 52.19 87.63 64.89 c 85.69 75.9 94.36 86.17 106.82 99.71 c h"),
        Layer(0x191621, "67 104 m 80 110 93 104 q 93 130 67 130 67 104 c h")
    ]
    static let laugh = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFFD359, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "32 68 m 37 58 l 68 74 l 68 82 l 34 91 l 32 81 l 51 77 l h 128 68 m 123 58 l 92 74 l 92 82 l 126 91 l 128 81 l 109 77 l h"),
        Layer(0x191621, "48 97 m 80 105 112 97 q 105 142 56 142 48 97 c h"),
        Layer(0xFF7192, "64 119 m 79 108 96 119 q 80 134 64 119 q h")
    ]
    static let wow = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xBA9AFF, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "31 45.56 m 33.76 63.96 38.36 70.4 54.92 74.08 c 38.36 77.76 33.76 84.2 31 101.68 c 27.32 84.2 22.72 77.76 6.16 74.08 c 22.72 70.4 27.32 63.96 31 45.56 c h 129 45.56 m 126.24 63.96 121.64 70.4 105.08 74.08 c 121.64 77.76 126.24 84.2 129 101.68 c 132.68 84.2 137.28 77.76 153.84 74.08 c 137.28 70.4 132.68 63.96 129 45.56 c h"),
        Layer(0xFFF6E6, "38 54.52 m 39.92 67.32 43.12 71.8 54.64 74.36 c 43.12 76.92 39.92 81.4 38 93.56 c 35.44 81.4 32.24 76.92 20.72 74.36 c 32.24 71.8 35.44 67.32 38 54.52 c h 122 54.52 m 120.08 67.32 116.88 71.8 105.36 74.36 c 116.88 76.92 120.08 81.4 122 93.56 c 124.56 81.4 127.76 76.92 139.28 74.36 c 127.76 71.8 124.56 67.32 122 54.52 c h"),
        Layer(0x191621, "68 114 m 68 93 92 93 92 114 c 92 135 68 135 68 114 c h")
    ]
    static let cry = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0x89CDFE, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "27 80 m 49 78 62 60 q 69 68 l 65 75 l 54 91 31 90 q h 133 80 m 111 78 98 60 q 91 68 l 95 75 l 106 91 129 90 q h"),
        Layer(0x191621, "61 119 m 65 95 95 95 99 119 c 82 112 61 119 q h"),
        Layer(0xFFF6E6, "37 91 m 54 87 l 54 142 l 50 155 36 154 37 141 c h 123 91 m 106 87 l 106 142 l 110 155 124 154 123 141 c h")
    ]
    static let hug = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0x68E3CC, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "30 76 m 47 48 63 75 q 65 81 59 81 q 46 71 34 81 q 29 82 30 76 q h 130 76 m 113 48 97 75 q 95 81 101 81 q 114 71 126 81 q 131 82 130 76 q h"),
        Layer(0x191621, "74.26 83.68 m 72.62 80.4 76.72 80.4 q 81.64 79.58 86.56 80.4 q 90.66 81.22 88.2 84.5 q 83.28 90.24 l 80.82 92.7 78.36 89.42 q h"),
        Layer(0x191621, "80 155.56 m 60.95 140.32 43.17 127.62 43.17 109.84 c 43.17 89.52 67.3 81.9 80 100.95 c 93.97 81.9 116.83 90.79 116.83 109.84 c 116.83 126.35 101.59 139.05 80 155.56 c h"),
        Layer(0xFF7192, "80 149.96 m 63.95 137.12 48.97 126.42 48.97 111.44 c 48.97 94.32 69.3 87.9 80 103.95 c 91.77 87.9 111.03 95.39 111.03 111.44 c 111.03 125.35 98.19 136.05 80 149.96 c h"),
        Layer(0x191621, "15 122 m 15 92 64 103 64 128 c 64 153 16 141 15 122 c h 145 122 m 145 92 96 103 96 128 c 96 153 144 141 145 122 c h"),
        Layer(0xFFF6E6, "21 121 m 21 100 59 110 58 127 c 58 144 22 134 21 121 c h 139 121 m 139 100 101 110 102 127 c 102 144 138 134 139 121 c h")
    ]
    static let fire = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFF7140, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "25 56 m 72 78 l 61 110 33 84 q h 135 56 m 88 78 l 99 110 127 84 q h"),
        Layer(0xFFF6E6, "32 68 m 63 81 l 47 95 32 68 q h 128 68 m 97 81 l 113 95 128 68 q h"),
        Layer(0x191621, "62 99 m 82 108 l 99 98 l 85 142 62 99 q h"),
        Layer(0x191621, "63 46 m 46 32 64 12 q 70 24 l 81 16 81 2 q 99 11 98 28 q 108 19 l 116 36 98 47 q h"),
        Layer(0xFFDA52, "67 42 m 58 32 64 24 q 70 33 l 83 21 85 15 q 95 25 91 39 q 103 31 l 96 42 l h")
    ]
    static let kiss = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFFB485, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "30 76 m 47 48 63 75 q 65 81 59 81 q 46 71 34 81 q 29 82 30 76 q h 92 87 m 96 72 111 64 126 73 c 132 77 128 80 q 113 79 104 84 96 91 c 89 95 92 87 q h"),
        Layer(0x191621, "68 91 m 91 85 91 99 q 91 104 86 106 q 98 118 72 125 q 68 117 l 86 111 69 108 q 69 103 l 88 96 67 99 q h"),
        Layer(0x191621, "132.25 138.3 m 115.59 131.34 100.35 125.94 96.72 113.29 c 92.58 98.83 108.19 88.48 121.11 99.45 c 127.17 83.04 145.24 84.7 149.13 98.26 c 152.5 110 144.25 122.15 132.25 138.3 c h"),
        Layer(0xFF7192, "130.4 131.84 m 117.99 126.66 106.64 122.63 103.94 113.21 c 100.86 102.45 112.48 94.74 122.11 102.91 c 126.61 90.69 140.08 91.93 142.97 102.02 c 145.48 110.77 139.33 119.81 130.4 131.84 c h")
    ]
    static let blush = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFFC6CE, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "32 64 m 46 83 63 66 q 67 74 l 47 98 26 72 q h 128 64 m 114 83 97 66 q 93 74 l 113 98 134 72 q h"),
        Layer(0xEA4877, "20 94 m 28 91 l 24 108 l 16 110 l h 34 91 m 42 88 l 37 107 l 29 110 l h 47 88 m 55 87 l 51 104 l 43 107 l h 140 94 m 132 91 l 136 108 l 144 110 l h 126 91 m 118 88 l 123 107 l 131 110 l h 113 88 m 105 87 l 109 104 l 117 107 l h"),
        Layer(0x191621, "60 103 m 80 120 100 103 q 104 110 l 80 135 56 111 q h")
    ]
    static let sleepy = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xB8BCFF, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "25 72 m 46 94 69 73 q 68 84 l 47 104 22 81 q h 135 72 m 114 94 91 73 q 92 84 l 113 104 138 81 q h"),
        Layer(0x191621, "71 113 m 71 95 89 95 89 113 c 89 131 71 131 71 113 c h"),
        Layer(0x191621, "79 10 m 119 5 l 120 14 l 101 35 l 122 33 l 123 43 l 82 48 l 81 39 l 100 18 l 80 21 l h"),
        Layer(0xFFF6E6, "69 5 m 109 1 l 110 10 l 91 31 l 112 29 l 113 39 l 72 44 l 71 35 l 90 14 l 70 16 l h")
    ]
    static let nervous = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0x93E6EF, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "33 54 m 65 63 l 62 71 l 30 62 l h 43 83 m 43 70 58 70 58 83 c 58 96 43 96 43 83 c h 127 54 m 95 63 l 98 71 l 130 62 l h 117 83 m 117 70 102 70 102 83 c 102 96 117 96 117 83 c h"),
        Layer(0x191621, "47 114 m 60 98 l 75 108 l 89 98 l 104 108 l 110 103 l 116 110 l 105 121 l 90 110 l 76 121 l 62 110 l 54 120 l h"),
        Layer(0x191621, "129 25 m 125 43 108 53 108 67 c 108 92 149 94 149 67 c 149 54 136 43 129 25 c h"),
        Layer(0xFFF6E6, "129 43 m 126 51 115 60 115 67 c 115 84 142 84 142 67 c 142 60 134 53 129 43 c h")
    ]
    static let cool = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xFBD263, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "13 60 m 147 60 l 146 72 l 138 74 l 136 110 92 106 88 75 c 72 75 l 66 107 23 109 22 74 c 14 72 l h"),
        Layer(0xFFF6E6, "40 68 m 51 68 l 36 87 l 31 80 l h 105 68 m 116 68 l 100 87 l 95 80 l h"),
        Layer(0x191621, "60 109 m 91 116 108 99 q 99 130 62 118 q h"),
        Layer(0xFFF6E6, "122.5 42.16 m 124.36 54.56 127.46 58.9 138.62 61.38 c 127.46 63.86 124.36 68.2 122.5 79.98 c 120.02 68.2 116.92 63.86 105.76 61.38 c 116.92 58.9 120.02 54.56 122.5 42.16 c h")
    ]
    static let dizzy = [
        Layer(0x191621, "6.08 75.78 m 7.14 50.43 15.58 12.42 22.98 5.02 c 26.14 1.86 31.42 5.02 q 41.98 10.3 56.77 22.98 64.16 32.48 c 80 29.31 96.9 32.48 q 104.29 22.98 121.18 9.25 131.74 3.97 c 137.02 1.86 139.14 7.14 q 144.42 19.81 152.86 50.43 153.92 76.83 c 159.2 87.39 158.14 94.78 q 133.86 97.95 l 157.09 104.29 l 156.03 110.62 152.86 115.9 q 130.69 112.74 l 146.53 123.3 l 133.86 139.14 108.51 149.7 80 149.7 c 50.43 149.7 27.2 140.19 13.47 123.3 c 29.31 112.74 l 7.14 115.9 l 3.97 111.68 2.91 104.29 q 25.09 97.95 l 1.86 94.78 l 1.86 85.28 6.08 75.78 q h"),
        Layer(0xC8E28E, "10 76 m 11 52 19 16 26 9 c 29 6 34 9 q 44 14 58 26 65 35 c 80 32 96 35 q 103 26 119 13 129 8 c 134 6 136 11 q 141 23 149 52 150 77 c 155 87 154 94 q 131 97 l 153 103 l 152 109 149 114 q 128 111 l 143 121 l 131 136 107 146 80 146 c 52 146 30 137 17 121 c 32 111 l 11 114 l 8 110 7 103 q 28 97 l 6 94 l 6 85 10 76 q h"),
        Layer(0x191621, "69 90 m 54 115 17 101 22 73 c 25 48 66 46 69 73 c 72 93 39 100 39 78 c 48 78 l 48 86 62 83 60 74 c 58 59 34 60 32 75 c 29 93 52 103 63 85 c h 91 90 m 106 115 143 101 138 73 c 135 48 94 46 91 73 c 88 93 121 100 121 78 c 112 78 l 112 86 98 83 100 74 c 102 59 126 60 128 75 c 131 93 108 103 97 85 c h"),
        Layer(0x191621, "63 118 m 81 90 98 118 q 94 124 l 80 112 66 124 q h")
    ]
    // END
}

struct DuoArt:View {
    var reaction:DuoReaction?=nil
    var body:some View {
        let w:CGFloat=reaction==nil ? 256:160
        let h:CGFloat=reaction==nil ? 168:160
        Canvas { c,s in
            let k=min(s.width/w,s.height/h)
            c.translateBy(x:(s.width-k*w)/2,y:(s.height-k*h)/2)
            c.scaleBy(x:k,y:k)
            for layer in reaction.map(DuoInk.sticker) ?? DuoInk.duo {
                c.fill(layer.path,with:.color(layer.color))
            }
        }.accessibilityHidden(true)
    }
}

// Both native room panels use the same choices. Never attach playback
// commands to presentation or dismissal of the confirmation.
struct DuoBreakControl:View {
    @ObservedObject var room:DuoRoom
    @State private var confirming=false
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.dynamicTypeSize) private var typeSize
    private var returning:Bool {room.myBreak != nil}
    private var label:String {NekoLanguage.text(returning ? "I'm back!":"Be right back")}
    private var accent:Color {returning ? Color(red:0.41,green:0.94,blue:0.78):Color(red:1,green:0.85,blue:0.43)}
    var body:some View {
        if let scope=room.breakScope {
            Button {confirming=true} label:{
                Label(label,systemImage:returning ? "hand.wave.fill":"cup.and.saucer.fill")
                    .fontWeight(.semibold).foregroundStyle(returning ? accent:Color.primary)
                    .contentTransition(.symbolEffect(.replace))
                    #if os(iOS)
                    .labelStyle(.iconOnly).font(.title3).frame(width:44,height:44)
                    #else
                    .frame(minHeight:28)
                    #endif
                    .contentShape(Rectangle())
            }.buttonStyle(.plain)
                .help(returning ? label:NekoLanguage.text("Tell your partner you’re stepping away"))
                .accessibilityLabel(label)
                .accessibilityIdentifier("neko.room.break")
                .onChange(of:scope){_,_ in confirming=false}
                .onChange(of:room.myBreak){_,_ in confirming=false}
                .onChange(of:room.ended){_,_ in confirming=false}
                #if os(iOS)
                .sheet(isPresented:$confirming){
                    ScrollView { choices.padding(.top,7) }
                        .presentationDragIndicator(.visible)
                        .presentationDetents(typeSize.isAccessibilitySize ? [.large]:[.height(308),.large])
                        .presentationBackground(Color(red:0.10,green:0.09,blue:0.14))
                        .preferredColorScheme(.dark)
                }
                #else
                .popover(isPresented:$confirming){
                    choices.frame(width:308).fixedSize(horizontal:false,vertical:true)
                        .background(Color(red:0.10,green:0.09,blue:0.14))
                        .preferredColorScheme(.dark)
                }
                #endif
        }
    }
    private var hint:String {
        if room.ended {
            if returning {
                return NekoLanguage.isEnglish ? "Let your partner know you’re ready to choose." :
                    "Avísale a tu pareja que ya puedes elegir."
            }
            return NekoLanguage.isEnglish ? "Let your partner know you’ll be back. Nothing will start while you’re away." :
                "Avísale a tu pareja que ya vuelves. Nada empezará mientras estés fuera."
        }
        if !returning {
            return NekoLanguage.text(room.canPauseForBreak ? "Your partner will see that you’ll be right back." :
                "The video is already paused. You can still let your partner know.")
        }
        if room.canResumeBreak {return NekoLanguage.text("Tell your partner you’re back and pick up where you paused.")}
        if room.paused && room.partnerAway {return NekoLanguage.text("Your partner is away too. The video will stay paused.")}
        return NekoLanguage.text("We’ll let your partner know. Playback won’t change.")
    }
    private var choices:some View {
        let transport=returning ? room.canResumeBreak:room.canPauseForBreak
        return VStack(spacing:10){
            HStack(alignment:.center,spacing:13) {
                DuoArt(reaction:returning ? .hug:.sleepy)
                    .frame(width:55,height:55).rotationEffect(.degrees(-8))
                    .overlay(alignment:.bottomTrailing){
                        Image(systemName:returning ? "sparkles":"cup.and.saucer.fill")
                            .font(.system(size:16,weight:.bold)).foregroundStyle(accent)
                            .padding(3).background(Color.black,in:Circle()).offset(x:3,y:3)
                    }.accessibilityHidden(true)
                VStack(alignment:.leading,spacing:4){
                    let title=returning ? "You’re back!" : (transport ? "Pause the video?":"Be right back")
                    Text(NekoLanguage.text(title)).font(.headline.bold()).accessibilityAddTraits(.isHeader)
                    Text(hint).foregroundStyle(.white.opacity(0.82)).font(.callout)
                }.frame(maxWidth:.infinity,alignment:.leading).fixedSize(horizontal:false,vertical:true)
            }.padding(.bottom,4)
            if transport {
                choice(returning ? "Resume together":"Pause and notify",icon:returning ? "play.fill":"pause.fill",transport:true,primary:true)
            }
            choice(!returning && transport ? "Keep playing":"Just let them know",icon:!returning && transport ? "play.fill":"paperplane.fill",transport:false,primary:!transport)
            Button {confirming=false} label:{
                Text(NekoLanguage.text("Cancel")).font(.callout.weight(.semibold)).foregroundStyle(.white.opacity(0.86))
                    .frame(maxWidth:.infinity,minHeight:44).contentShape(Rectangle())
            }.buttonStyle(.plain).keyboardShortcut(.cancelAction)
        }.padding(17).foregroundStyle(.white)
            .animation(reduce ? nil:.easeOut(duration:0.16),value:transport)
    }
    private func choice(_ title:String,icon:String,transport:Bool,primary:Bool)->some View {
        let scope=room.breakScope,breakID=room.myBreak
        return Button {
            confirming=false
            guard let scope,scope==room.breakScope,breakID==room.myBreak else{return}
            if breakID != nil {room.returnFromBreak(resume:transport)}
            else {room.takeBreak(pause:transport)}
        } label:{
            HStack(spacing:12){
                Image(systemName:icon).frame(width:20)
                Text(NekoLanguage.text(title)).fixedSize(horizontal:false,vertical:true)
                Spacer(minLength:0)
            }
            .font(.body.weight(.bold)).padding(.horizontal,14).padding(.vertical,4)
            .frame(maxWidth:.infinity,minHeight:46)
            .foregroundStyle(primary ? Color(red:0.10,green:0.08,blue:0.14):.white)
            .background(primary ? accent:Color.white.opacity(0.09),
                        in:UnevenRoundedRectangle(topLeadingRadius:8,bottomLeadingRadius:8,bottomTrailingRadius:19,topTrailingRadius:8))
            .contentShape(Rectangle())
        }.buttonStyle(.plain)
            .accessibilityIdentifier(transport ? "neko.room.break.playback":"neko.room.break.notify")
    }
}

enum DuoQuickPhrase:String,CaseIterable {
    case wow="Did you see that?",laugh="I can’t stop laughing!",heart="I love watching this with you"
    case hug="One more episode?",sleepy="Call it a night?"
    case check="Still there?",here="I’m here"
    var text:String {
        switch self {
        case .check:return NekoLanguage.isEnglish ? rawValue:"¿Sigues ahí?"
        case .here:return NekoLanguage.isEnglish ? rawValue:"¡Aquí sigo!"
        default:return NekoLanguage.text(rawValue)
        }
    }
    var sticker:DuoReaction {
        switch self {
        case .wow:return .wow
        case .laugh:return .laugh
        case .heart:return .heart
        case .hug:return .hug
        case .sleepy:return .sleepy
        case .check:return .nervous
        case .here:return .cool
        }
    }
    func inserting(into draft:String)->String? {
        let trimmed=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        let result=trimmed.isEmpty ? text:trimmed+" "+text
        return result.unicodeScalars.count<=240 ? result:nil
    }
}

// The picker can edit the draft only. No transport or send callbacks are
// passed in, and a too-long phrase never replaces or truncates existing text.
struct DuoQuickPhrases:View {
    @Binding var draft:String
    let focus:(Bool)->Void
    @Environment(\.dynamicTypeSize) private var size
    @State private var showing=false
    @State private var inserted=false
    private var title:String {NekoLanguage.text("Quick phrases")}
    private var background:Color {Color(red:0.10,green:0.09,blue:0.14)}
    private var accent:Color {Color(red:1,green:0.85,blue:0.43)}
    private var full:Bool {DuoQuickPhrase.allCases.contains{$0.inserting(into:draft)==nil}}
    var body:some View {
        Button {
            focus(false)
            inserted=false
            showing=true
        } label:{
            Image(systemName:"bolt.fill").font(.system(size:17,weight:.bold)).foregroundStyle(accent)
                #if os(iOS)
                .frame(width:44,height:46)
                #else
                .frame(width:36,height:38)
                #endif
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(title).help(title)
            .accessibilityHint(NekoLanguage.text("Add one to your draft, then edit or send."))
            .accessibilityIdentifier("neko.room.phrases")
            #if os(iOS)
            .sheet(isPresented:$showing,onDismiss:finish) {
                ScrollView {picker.padding(.top,5)}
                    .presentationDetents(size.isAccessibilitySize ? [.large]:[.height(492),.large])
                    .presentationDragIndicator(.visible)
                    .presentationBackground(background).preferredColorScheme(.dark)
            }
            #else
            .popover(isPresented:$showing) {
                picker.frame(width:289).fixedSize(horizontal:false,vertical:true)
                    .background(background).preferredColorScheme(.dark)
            }
            .onChange(of:showing){_,value in if !value {finish()}}
            #endif
    }
    private func finish(){
        if inserted {inserted=false;focus(true)}
    }
    private var picker:some View {
        VStack(alignment:.leading,spacing:4) {
            HStack(spacing:5){
                Label(title,systemImage:"bolt.fill").font(.headline.bold()).foregroundStyle(accent)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength:0)
                Button {showing=false} label:{
                    Image(systemName:"xmark").font(.callout.weight(.bold)).frame(width:44,height:44)
                        .contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(NekoLanguage.text("Cancel")).keyboardShortcut(.cancelAction)
            }
            Text(NekoLanguage.text(full ? "Some phrases won’t fit. Shorten your draft first.":"Add one to your draft, then edit or send."))
                .font(.callout).fixedSize(horizontal:false,vertical:true)
                .foregroundStyle(full ? accent:Color.white.opacity(0.82)).padding(.bottom,6)
            ForEach(DuoQuickPhrase.allCases,id:\.self){phrase in
                let fits=phrase.inserting(into:draft) != nil
                Button {
                    guard let value=phrase.inserting(into:draft) else{return}
                    draft=value
                    inserted=true
                    showing=false
                } label:{
                    HStack(spacing:10) {
                        DuoArt(reaction:phrase.sticker).frame(width:32,height:32)
                        Text(phrase.text).font(.body.weight(.medium)).multilineTextAlignment(.leading)
                            .fixedSize(horizontal:false,vertical:true)
                    }.padding(.vertical,4).frame(maxWidth:.infinity,minHeight:44,alignment:.leading)
                        .contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(!fits)
            }
        }.foregroundStyle(.white).padding(.horizontal,16).padding(.top,8).padding(.bottom,14)
    }
}

struct DuoMessageField<Content:View>:View {
    @Binding var draft:String
    let active:Bool
    let focus:(Bool)->Void
    @ViewBuilder let field:()->Content
    var body:some View {
        HStack(spacing:2){
            DuoQuickPhrases(draft:$draft,focus:focus)
            field().textFieldStyle(.plain).frame(maxWidth:.infinity)
            if draft.unicodeScalars.count>=200 {
                Text(String(max(0,240-draft.unicodeScalars.count))).font(.caption.monospacedDigit())
                    .foregroundStyle(draft.unicodeScalars.count>=240 ? .yellow:.white.opacity(0.75))
                    .accessibilityHidden(true)
            }
        }.padding(.trailing,9)
            .background(.white.opacity(active ? 0.09:0.055))
            .overlay(alignment:.bottom) {
                Rectangle().fill(active ? Color.mint:.white.opacity(0.22)).frame(height:active ? 2:1)
            }
    }
}

private struct DuoQuoteLine:View {
    let note:DuoNote
    var body:some View {
        HStack(spacing:5){
            Image(systemName:"arrowshape.turn.up.left.fill").font(.caption2).foregroundStyle(.mint)
            Text(NekoLanguage.text(note.mine ? "You":"Your partner")).fontWeight(.bold).foregroundStyle(.mint)
            Text(verbatim:note.text).lineLimit(1).truncationMode(.tail).foregroundStyle(Color.white.opacity(0.83))
        }.font(.caption).accessibilityElement(children:.combine)
    }
}

struct DuoDraftQuote:View {
    @ObservedObject var room:DuoRoom
    var body:some View {
        if let note=room.original(room.replyingTo){
            HStack {
                DuoQuoteLine(note:note)
                Spacer(minLength:0)
                Button(action:room.cancelReply){
                    Image(systemName:"xmark").font(.callout.weight(.bold))
                        #if os(iOS)
                        .frame(width:44,height:44)
                        #else
                        .frame(width:30,height:30)
                        #endif
                        .contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(NekoLanguage.text("Cancel reply"))
            }.padding(.leading,9).background(.white.opacity(0.06),in:RoundedRectangle(cornerRadius:9))
        }
    }
}

struct DuoMessageText:View {
    @ObservedObject var room:DuoRoom
    let note:DuoNote
    let jump:(UUID)->Void
    var body:some View {
        VStack(alignment:.leading,spacing:5) {
            if let id=note.replyTo {
                if let source=room.original(id){
                    Button {jump(id)} label:{
                        DuoQuoteLine(note:source).padding(.vertical,6).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityHint(NekoLanguage.text("Show original message"))
                } else {
                    Text(NekoLanguage.text("Original message unavailable")).font(.caption).italic().foregroundStyle(.secondary)
                }
            }
            content
        }
        .contextMenu {
            if room.supportsReplies && note.addressable {
                Button(NekoLanguage.text("Reply"),systemImage:"arrowshape.turn.up.left"){room.beginReply(to:note)}
            }
        }
    }
    private var content:some View {
        HStack(spacing:6){
            if let r=note.reaction {DuoArt(reaction:r).frame(width:29,height:29)}
            if let notice=note.notice {
                DuoArt(reaction:notice == .back ? .hug:.sleepy).frame(width:28,height:28)
                Text(verbatim:note.text).fontWeight(.semibold).fixedSize(horizontal:false,vertical:true)
                    .foregroundStyle(notice == .back ? Color.mint:Color(red:1,green:0.85,blue:0.43))
            } else {
                Text(verbatim:note.text).textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
            }
        }
    }
}

struct DuoStickerButton:View {
    @ObservedObject var room:DuoRoom
    var reaction:DuoReaction
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var hover=false
    @State private var pop=false
    var body:some View {
        Button {
            room.react(reaction)
            if !reduce {
                withAnimation(.snappy(duration:0.14)) {pop=true}
                DispatchQueue.main.asyncAfter(deadline:.now()+0.14){withAnimation(.bouncy(duration:0.34)){pop=false}}
            }
        } label:{
            DuoArt(reaction:reaction).frame(width:34,height:34)
                .scaleEffect(!reduce && (pop || hover) ? pop ? 1.24 : 1.1 : 1)
                .rotationEffect(.degrees(!reduce && (pop || hover) ? pop ? 9 : -8 : 0))
                .frame(maxWidth:.infinity,minHeight:44).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(reaction.label).help(reaction.label)
        .onHover { h in withAnimation(reduce ? nil:.easeOut(duration:0.16)){hover=h} }
    }
}

struct DuoNoteReactions:View {
    @ObservedObject var room:DuoRoom
    let note:DuoNote
    @State private var choosing=false
    @State private var hovering=false
    @Environment(\.accessibilityReduceMotion) private var reduce
    #if os(iOS)
    private let size:CGFloat=44
    #else
    private let size:CGFloat=30
    #endif
    private var label:String {
        NekoLanguage.isEnglish ? "React or reply to message":"Reaccionar o responder al mensaje"
    }
    private var summary:String {
        let mine=note.mineReply.map{NekoLanguage.text("You")+" · "+$0.label}
        let peer=note.peerReply.map{NekoLanguage.text("Your partner")+" · "+$0.label}
        return [mine,peer].compactMap{$0}.joined(separator:", ")
    }
    var body:some View {
        if room.supportsReplies && note.addressable {
            Button {choosing.toggle()} label:{
                ZStack {
                    if note.mineReply==nil && note.peerReply==nil {
                        Image(systemName:"face.smiling").font(.system(size:16,weight:.medium))
                            .overlay(alignment:.topTrailing){
                                Image(systemName:"plus.circle.fill").font(.system(size:10,weight:.bold))
                                    .symbolRenderingMode(.palette).foregroundStyle(.black,.white).offset(x:5,y:-3)
                            }.opacity(choosing || hovering ? 1:0.7)
                    }
                    if let peer=note.peerReply {
                        DuoArt(reaction:peer).frame(width:23,height:23)
                            .offset(x:note.mineReply==nil ? 0:-5,y:note.mineReply==nil ? 0:-5)
                    }
                    if let mine=note.mineReply {
                        DuoArt(reaction:mine).frame(width:23,height:23)
                            .background(Color.mint.opacity(0.24),in:Circle())
                            .offset(x:note.peerReply==nil ? 0:5,y:note.peerReply==nil ? 0:5)
                    }
                }.scaleEffect(hovering && !reduce ? 1.08:1)
                    .animation(reduce ? nil:.snappy(duration:0.22),value:note.peerReply)
                    .animation(reduce ? nil:.snappy(duration:0.22),value:note.mineReply)
                    .frame(width:size,height:size).contentShape(Rectangle())
            }.buttonStyle(.plain)
                .accessibilityLabel(label).accessibilityValue(summary)
                .help(summary.isEmpty ? label:summary)
                .onHover {hovering=$0}
                .popover(isPresented:$choosing) {
                    picker.presentationCompactAdaptation(.popover)
                }
        }
    }
    private var picker:some View {
        VStack(spacing:6){
            LazyVGrid(columns:Array(repeating:GridItem(.fixed(44),spacing:4),count:4),spacing:4){
                ForEach(DuoReaction.allCases,id:\.self){reaction in
                    let selected=note.mineReply==reaction
                    let action=selected ? (NekoLanguage.isEnglish ? "Remove ":"Quitar ")+reaction.label:reaction.label
                    Button {
                        choosing=false
                        room.react(reaction,to:note)
                    } label:{
                        DuoArt(reaction:reaction).frame(width:34,height:34)
                            .frame(width:44,height:44)
                            .background(selected ? Color.mint.opacity(0.2):.clear,in:RoundedRectangle(cornerRadius:10))
                            .overlay(alignment:.bottomTrailing){
                                if selected {
                                    Image(systemName:"checkmark.circle.fill").symbolRenderingMode(.palette)
                                        .font(.system(size:13,weight:.bold)).foregroundStyle(.black,.mint)
                                }
                            }.contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel(action).help(action)
                }
            }
            Button {
                choosing=false
                room.beginReply(to:note)
            } label:{
                Label(NekoLanguage.text("Reply"),systemImage:"arrowshape.turn.up.left")
                    .font(.callout.bold()).frame(maxWidth:.infinity,minHeight:size).contentShape(Rectangle())
            }.buttonStyle(.plain).foregroundStyle(.mint)
            if let mine=note.mineReply {
                Button {
                    choosing=false
                    room.react(mine,to:note)
                } label:{
                    Label(NekoLanguage.isEnglish ? "Remove reaction":"Quitar reacción",systemImage:"minus.circle")
                        .font(.callout).frame(maxWidth:.infinity,minHeight:size).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }.frame(width:188).padding(12)
    }
}

struct DuoInvitationDestination:View {
    let room:DuoRoom
    let target:DuoInvitation
    var body:some View {
        let destination=room.destination(target)
        let custom=destination==target.address
        let name=target.remote ? NekoLanguage.text("Remote connection"):NekoLanguage.text("Local network")
        VStack(alignment:.leading,spacing:4){
            Label(custom ? name:destination,systemImage:target.remote ? "lock.fill":"wifi")
                .font(.headline).fixedSize(horizontal:false,vertical:true)
            if custom {
                Text(verbatim:destination).font(.callout.monospaced()).foregroundStyle(.white.opacity(0.78))
                    .fixedSize(horizontal:false,vertical:true).textSelection(.enabled)
            }
        }
    }
}

struct DuoInvitationExpiry:View {
    let expires:Int
    var body:some View {
        let end=Date(timeIntervalSince1970:Double(expires))
        HStack(spacing:6){
            Image(systemName:"timer").accessibilityHidden(true)
            Text(NekoLanguage.text("Invitation expires in")).fixedSize(horizontal:false,vertical:true)
            Text(timerInterval:min(Date.now,end)...end,countsDown:true)
                .monospacedDigit().fixedSize().foregroundStyle(.primary)
        }
        #if os(macOS)
        .font(.system(size:12,weight:.medium))
        #else
        .font(.footnote.weight(.medium))
        #endif
        .accessibilityElement(children:.combine)
    }
}

// Only the compact remote recedes. A pause, unread activity or an
// accessibility preference brings back full contrast immediately.
struct DuoDockVisibility:ViewModifier {
    let eligible:Bool
    @Environment(\.accessibilityReduceTransparency) private var solid
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.accessibilityVoiceOverEnabled) private var spoken
    @Environment(\.colorSchemeContrast) private var contrast
    @State private var hover=false
    @State private var idle=false
    @State private var interaction=0
    private var canDim:Bool {eligible && !hover && !solid && !spoken && contrast == .standard}
    func body(content:Content)->some View {
        let dimmed=canDim && idle
        content
            .opacity(dimmed ? 0.57:1)
            .animation(still ? nil:.easeOut(duration:dimmed ? 0.6:0.12),value:dimmed)
            .onHover {hover=$0}
            #if os(iOS)
            .simultaneousGesture(TapGesture().onEnded {interaction &+= 1})
            #endif
            .task(id:canDim ? interaction:nil) {
                idle=false
                guard canDim else{return}
                do {try await Task.sleep(for:.milliseconds(3500))}catch{return}
                idle=true
            }
    }
}

struct DuoStickerPalette:View {
    @ObservedObject var room:DuoRoom
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var page=0

    var body:some View {
        #if os(iOS)
        ViewThatFits(in:.horizontal) {
            palette(size:6).frame(minWidth:308)
            palette(size:4)
        }
        #else
        palette(size:6)
        #endif
    }

    private func palette(size:Int)->some View {
        let pages=(DuoReaction.allCases.count+size-1)/size
        let current=page%pages
        let next=(current+1)%pages
        let back=pages==2 && next==0
        let label=back ? NekoLanguage.text("Previous reactions"):NekoLanguage.text("More reactions")
        return HStack(spacing:0){
            ForEach(Array(DuoReaction.allCases.dropFirst(current*size).prefix(size)),id:\.self){value in
                DuoStickerButton(room:room,reaction:value).transition(.opacity)
            }
            if pages>1 {
                Button {withAnimation(reduce ? nil:.easeOut(duration:0.14)){page=next}} label:{
                    VStack(spacing:5) {
                        Image(systemName:back ? "chevron.backward":"chevron.forward").font(.system(size:13,weight:.bold))
                        HStack(spacing:3) {
                            ForEach(0..<pages,id:\.self){ i in
                                Circle().fill(.primary.opacity(i==current ? 1:0.32)).frame(width:4,height:4)
                            }
                        }
                    }.frame(width:44,height:44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(label).help(label)
                    .accessibilityValue(NekoLanguage.isEnglish ? "Page \(current+1) of \(pages)" : "Página \(current+1) de \(pages)")
            }
        }
    }
}

struct DuoBadge:View {
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var shown=false
    var body:some View {
        DuoArt().rotationEffect(.degrees(shown || reduce ? -3:12))
            .scaleEffect(shown || reduce ? 1:0.82)
            .onAppear{withAnimation(reduce ? nil:.bouncy(duration:0.55)){shown=true}}
    }
}

extension DuoPlan {
    var symbol:String {
        switch self {
        case .here:return "hand.wave.fill"
        case .next:return "forward.end.fill"
        case .choose:return "film.stack"
        case .done:return "moon.stars.fill"
        }
    }
    var sticker:DuoReaction {
        switch self {
        case .here:return .hug
        case .next:return .fire
        case .choose:return .cool
        case .done:return .sleepy
        }
    }
    var tone:Color {
        switch self {
        case .here:return Color(red:0.40,green:0.93,blue:0.81)
        case .next:return Color(red:1,green:0.76,blue:0.36)
        case .choose:return Color(red:1,green:0.55,blue:0.70)
        case .done:return Color(red:0.78,green:0.70,blue:1)
        }
    }
    var hint:String {
        let en=NekoLanguage.isEnglish
        switch self {
        case .here:return en ? "Let your partner know you’re here.":"Avísale a tu pareja que sigues aquí."
        case .next:return en ? "One more episode when you both agree and finish.":"Un episodio más cuando ambos terminen y estén de acuerdo."
        case .choose:return en ? "Suggest changing titles and turn off autoplay.":"Propón cambiar de título y desactiva la reproducción automática."
        case .done:return en ? "Turn off autoplay and stay in the room.":"Desactiva la reproducción automática sin salir de la sala."
        }
    }
}

struct DuoPlanMenu:View {
    @ObservedObject var room:DuoRoom
    var body:some View {
        if room.canPlan && !room.showPlans && room.myBreak==nil {
            let title=NekoLanguage.isEnglish ? "My status":"Mi estado"
            Menu {
                ForEach(room.planOptions,id:\.self){ value in
                    Button {room.setPlan(room.myPlan==value ? nil:value)} label:{
                        Label(value.label,systemImage:room.myPlan==value ? "checkmark":value.symbol)
                    }
                    .accessibilityHint(value.hint)
                    .help(value.hint)
                }
                if room.myPlan != nil {
                    Divider()
                    Button(NekoLanguage.isEnglish ? "Clear my status":"Borrar mi estado"){room.setPlan(nil)}
                }
            } label:{
                HStack(spacing:5){
                    Image(systemName:room.myPlan?.symbol ?? "person.wave.2")
                    Text(room.myPlan?.label ?? title).lineLimit(1).minimumScaleFactor(0.88)
                    Image(systemName:"chevron.down").font(.caption2.bold())
                }
                .foregroundStyle(room.myPlan?.tone ?? Color.mint)
                #if os(iOS)
                .font(.callout.weight(.semibold)).frame(minHeight:44)
                #else
                .font(.system(size:12,weight:.semibold)).frame(minHeight:28)
                #endif
                .contentShape(Rectangle())
            }
            #if os(macOS)
            .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
            #endif
            .accessibilityLabel(title)
            .accessibilityValue(room.myPlan?.label ?? (NekoLanguage.isEnglish ? "Not set":"Sin elegir"))
            .accessibilityIdentifier("neko.room.plan-menu")
        }
    }
}

// Keep end-of-episode decisions in the existing room, alongside chat and the
// current status. Changing a selection never leaves the room or dismisses chat.
struct DuoPlans:View {
    @ObservedObject var room:DuoRoom
    let browse:()->Void
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.dynamicTypeSize) private var typeSize
    private var en:Bool {NekoLanguage.isEnglish}
    private var clearTitle:String {en ? "Clear my status":"Borrar mi estado"}
    #if os(iOS)
    private let tapHeight:CGFloat=44
    #else
    private let tapHeight:CGFloat=24
    #endif
    private var heading:String {
        if room.myBreak != nil {return en ? "You’re on a break":"Estás en una pausa"}
        return en ? "What’s next?":"¿Qué sigue?"
    }
    var body:some View {
        VStack(alignment:.leading,spacing:10) {
            HStack(spacing:8){
                Text(heading).font(.headline.bold()).accessibilityAddTraits(.isHeader)
                Spacer(minLength:0)
                if room.marathon {
                    Button {room.setMarathon(false)} label:{
                        Label(NekoLanguage.text("Stop autoplay"),systemImage:"stop.fill")
                            .font(.callout.bold()).foregroundStyle(.mint)
                            .fixedSize(horizontal:false,vertical:true)
                            .frame(minHeight:tapHeight).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityIdentifier("neko.room.stop-autoplay")
                } else if room.myPlan != nil {
                    Button {room.setPlan(nil)} label:{
                        Image(systemName:"arrow.uturn.backward").font(.callout.bold())
                            .frame(width:44,height:tapHeight).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel(clearTitle).help(clearTitle)
                }
            }
            if !room.planHint.isEmpty {
                Text(room.planHint).font(.callout).foregroundStyle(.white.opacity(0.86))
                    .fixedSize(horizontal:false,vertical:true).accessibilityIdentifier("neko.room.plan-hint")
            }
            if room.myBreak==nil {
                let options=room.planOptions
                let columns=typeSize.isAccessibilitySize ? 1:2
                Grid(horizontalSpacing:8,verticalSpacing:7) {
                    ForEach(Array(stride(from:0,to:options.count,by:columns)),id:\.self){ index in
                        GridRow {
                            ForEach(Array(options[index..<min(index+columns,options.count)]),id:\.self){ value in
                                option(value).gridCellColumns(index==options.count-1 ? columns:1)
                            }
                        }
                    }
                }
            }
            if room.canChooseNext {
                Button(action:browse) {
                    Label(room.pickLabel,systemImage:"rectangle.stack.fill")
                        .font(.callout.bold()).multilineTextAlignment(.center)
                        .fixedSize(horizontal:false,vertical:true)
                        .frame(maxWidth:.infinity,minHeight:44).foregroundStyle(.mint).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityIdentifier("neko.room.pick")
            }
        }
        .frame(maxWidth:.infinity,alignment:.leading)
        .animation(reduce ? nil:.easeOut(duration:0.18),value:room.myPlan)
        .animation(reduce ? nil:.easeOut(duration:0.18),value:room.peerPlan)
        #if os(iOS)
        .sensoryFeedback(.selection,trigger:room.myPlan)
        #endif
    }
    private func option(_ value:DuoPlan)->some View {
        let chosen=value==room.myPlan
        let shape=UnevenRoundedRectangle(topLeadingRadius:8,bottomLeadingRadius:8,bottomTrailingRadius:16,topTrailingRadius:8)
        return Button {room.setPlan(chosen ? nil:value)} label:{
            HStack(spacing:5){
                DuoArt(reaction:value.sticker)
                    .frame(width:29,height:29)
                    .rotationEffect(.degrees(chosen && !reduce ? -9:0))
                    .overlay(alignment:.bottomTrailing) {
                        if chosen {
                            Image(systemName:"checkmark.circle.fill")
                                .font(.system(size:14,weight:.bold))
                                .symbolRenderingMode(.palette).foregroundStyle(Color.black,value.tone)
                                .offset(x:3,y:2).accessibilityHidden(true)
                        }
                    }
                Text(value.label).font(.callout.weight(.semibold))
                    .multilineTextAlignment(.leading).fixedSize(horizontal:false,vertical:true)
            }
            .padding(.horizontal,8).padding(.vertical,5)
            .frame(maxWidth:.infinity,minHeight:44,maxHeight:.infinity,alignment:.leading)
            .foregroundStyle(chosen ? value.tone:.white)
            .background(chosen ? value.tone.opacity(0.15):Color.white.opacity(0.06),in:shape)
            .overlay(shape.strokeBorder(chosen ? value.tone:Color.clear,lineWidth:1.5))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(chosen ? clearTitle:value.hint)
        .accessibilityLabel(value.label)
        .accessibilityHint(chosen ? clearTitle:value.hint)
        .accessibilityAddTraits(chosen ? .isSelected:[])
        .accessibilityIdentifier("neko.room.plan."+value.rawValue)
    }
}

struct DuoNextSwitch:View {
    @ObservedObject var room:DuoRoom
    var body:some View {
        if room.matches && !room.advancing && !room.ended && (room.nextNumber != nil || room.marathon) {
            let title=NekoLanguage.isEnglish ? "Autoplay together":"Reproducción automática"
            Toggle(isOn:Binding(get:{room.marathon},set:room.setMarathon)){
                VStack(alignment:.leading,spacing:2) {
                    Text(title).font(.callout.weight(.semibold))
                    if room.marathon || room.peerNext != nil || room.myPlan != nil || room.peerPlan != nil {
                        Text(room.marathonText).font(.caption).foregroundStyle(.secondary)
                    }
                }.fixedSize(horizontal:false,vertical:true)
            }
            .toggleStyle(.switch)
            .accessibilityLabel(title)
            .accessibilityHint(NekoLanguage.text("The next episode opens when both of you finish and both have enabled this option."))
            .help(NekoLanguage.text("Both of you need to turn this on. Each video will start paused until the other player is ready."))
        }
    }
}

struct DuoNextWait:View {
    @ObservedObject var room:DuoRoom
    var body:some View {
        VStack(alignment:.leading,spacing:10){
            HStack {
                if room.countdown>0 {
                    Text("\(room.countdown)").font(.title2.bold()).monospacedDigit()
                } else { NekoLoading() }
                Text(room.advancing ? NekoLanguage.text("Preparing the next episode…") : room.marathonText).font(.headline)
            }
            Button(NekoLanguage.text("Stop autoplay")){room.cancelAdvance()}.buttonStyle(.bordered)
        }
    }
}

