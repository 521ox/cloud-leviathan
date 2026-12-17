"""Cycles source surfaces for the Starfall shrine. Coordinates are metres."""
import bpy


def linear(hex_color):
    def channel(byte):
        x = byte / 255
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
    return tuple(channel((hex_color >> shift) & 255) for shift in (16, 8, 0)) + (1,)


PALETTES = {
    # Recess, body, wear, deposits, roughness, metallic.
    'stone': (0x4e4a42, 0xb7a685, 0xe1d1ac, 0x716045, .73, 0),
    'slate': (0x21272b, 0x50595c, 0x858b89, 0x414438, .81, 0),
    'bronze': (0x442819, 0xaf652f, 0xf7c373, 0x287369, .41, .94),
    'gold': (0x67431b, 0xe0a345, 0xffdc8d, 0x965029, .33, .96),
    'iron': (0x171c1f, 0x4d5358, 0xa89476, 0x953e19, .45, .86),
    'turquoise': (0x033d43, 0x1eb8ae, 0xb2fff3, 0x13867c, .23, .19),
    'cloth': (0x43141b, 0xaf3021, 0xf98941, 0x663027, .82, 0),
    'bark': (0x261914, 0x7d5c43, 0xb0936d, 0x697448, .86, 0),
    'rock': (0x252834, 0x616366, 0xa09781, 0x787e44, .82, 0),
    'lichen': (0x282d23, 0x686c37, 0x939558, 0x38482e, .92, 0),
    'paving': (0x544637, 0x917f65, 0xcdb08a, 0x676a3d, .79, 0),
    'leaf': (0x9e9067, 0xf7eaca, 0xfff9d8, 0xcac49a, .57, 0),
    'wood': (0x41271b, 0x8f5632, 0xc9905b, 0x64472e, .78, 0),
    'copper': (0x351c16, 0xbb6541, 0xffbe7a, 0x38766d, .39, .93),
    'steel': (0x182133, 0x677283, 0xdce6df, 0x9e5534, .37, .87),
    'ivory': (0x5a4030, 0xeac990, 0xffedd0, 0x886138, .59, 0),
    'hide': (0x0b1921, 0x345961, 0x618796, 0x355e51, .69, 0),
    'shell': (0x101e29, 0x306075, 0x85b5b3, 0x5c6a57, .52, .11),
    'heart': (0x3d081c, 0xb83145, 0xf87b60, 0x6d163a, .29, 0),
    'red': (0x400c18, 0xb02823, 0xf59158, 0x651e19, .54, .08),
    'leather': (0x21151b, 0x633729, 0xd18d58, 0x463830, .57, 0),
    'navy': (0x0c1428, 0x213653, 0x4f6d7b, 0x35414e, .7, 0),
    'jade': (0x0a3340, 0x168a87, 0x93e0bc, 0x477664, .3, .08),
    'glass': (0x10314a, 0x649cae, 0xd6fff6, 0x407c85, .16, .21),
    'ember': (0x8b2516, 0xff9c37, 0xffeda5, 0xb84414, .36, .07),
    'obsidian': (0x100f1d, 0x31303c, 0x71554f, 0x5b5c57, .49, .13),
    'skin': (0x723324, 0xd68959, 0xffcea6, 0xba6752, .55, 0),
    'hair': (0x160e11, 0x36201b, 0x955940, 0x543221, .61, 0),
    'linen': (0x704d35, 0xe5c790, 0xffeccb, 0x91744b, .84, 0),
    'moss': (0x11271a, 0x57763c, 0xbbc258, 0x325140, .91, 0),
    'verdigris': (0x142425, 0x30736c, 0xffc080, 0x3c9688, .53, .64),
    'boilerplate': (0x141d25, 0x566574, 0xb2aba0, 0x9b4d28, .44, .82),
}


class Finish:
    def __init__(self, name):
        self.material = bpy.data.materials.new('Weathered.' + name)
        self.material.use_nodes = True
        tree = self.material.node_tree
        self.tree = tree
        tree.nodes.clear()
        self.output = self.node('OutputMaterial', 1180, 100)
        self.surface = self.node('BsdfPrincipled', 850, 100)
        self.emit = self.node('Emission', 850, 330)
        coord = self.node('TexCoord', -1680, 450).outputs['Object']
        self.object_coord = coord
        pointiness = self.node('NewGeometry', -1280, -350).outputs['Pointiness']
        edge = self.remap(pointiness, .499, .545, -650, -380)
        cavity = self.remap(pointiness, .445, .502, -650, -570)
        self.xy = 0
        recess, body, wear, deposit, roughness, metallic = PALETTES[name]
        if name == 'bark':
            growth = self.node('Attribute', -1700, 820)
            growth.attribute_name = 'Growth'
            anisotropic = self.node('VectorMath', -1470, 680)
            anisotropic.operation = 'MULTIPLY'
            self.put(anisotropic.inputs[0], growth.outputs['Vector'])
            anisotropic.inputs[1].default_value = (3.8, 3.8, .36)
            coord = anisotropic.outputs[0]

        if name in ('wood','shell','hide','heart','leather'):
            mapping=self.node('VectorMath', -1480, 780)
            mapping.operation='MULTIPLY'
            self.put(mapping.inputs[0],coord)
            mapping.inputs[1].default_value={'wood':(1.47,.094,2),'shell':(.54,.29,.74),'hide':(.64,.4,1.15),
                'heart':(1.7,1.7,.82),'leather':(3,3,3)}[name]
            coord=mapping.outputs[0]

        def noise(scale, y, distortion=0):
            n = self.node('TexNoise', -1220, y)
            self.put(n.inputs['Vector'], coord)
            n.inputs['Scale'].default_value = scale
            n.inputs['Detail'].default_value = 5.5
            n.inputs['Roughness'].default_value = .66
            n.inputs['Distortion'].default_value = distortion
            return n.outputs['Fac']

        stain = noise(1.52, 1240, .55)
        chip = noise(4.8 if name in ('bark','wood') else 9.8, 810, .37)
        pores = noise(18 if name in ('leaf','bark','wood') else 67, 395, .16)
        body_factor = self.remap(chip, .24, .69, -900, 860)
        freckles = self.remap(pores, .26, .64, -900, 570)
        mottling = self.math('MULTIPLY_ADD', stain, .74, self.math('MULTIPLY', chip, .26))
        patina = self.remap(mottling, .505 if metallic else .54, .645, -320, 1120)
        self.wear = self.math('MULTIPLY', edge, self.remap(chip,.21,.59,-510,1380))
        self.soil = self.math('MULTIPLY', patina, self.math('SUBTRACT',1,edge))
        # Convex edges lose oxide first. Pointiness varies over the actual high-poly bevels.
        exposed = self.math('MAXIMUM', edge, self.remap(pores, .63, .72, -880, 215))
        low = self.mix(recess, body, body_factor, -300, 825)
        tarnished = self.mix(low, deposit, patina, -45, 825)
        burnished = self.mix(tarnished, wear, exposed, 175, 825)
        self.color = self.mix(recess, burnished, self.math('MULTIPLY', cavity, self.math('MULTIPLY_ADD', freckles,.30,.70)), 408, 765)
        self.roughness = self.math('ADD', self.math('MULTIPLY_ADD', pores, .51, roughness - .21),
                                   self.math('SUBTRACT', self.math('MULTIPLY', patina, .24), self.math('MULTIPLY', exposed,.18)))
        self.metallic = self.math('MULTIPLY', metallic, self.math('MULTIPLY_ADD', patina, -.88, 1))
        relief = self.math('ADD', self.math('MULTIPLY', pores, .59), self.math('MULTIPLY', chip, .41))
        if name in ('bark','wood','hide','shell'):
            fissures = self.remap(chip, .38, .51, -480, -255)
            self.color = self.mix(recess, self.color, self.math('MULTIPLY_ADD',fissures,.74,.26), 625, 720)
            relief = self.math('MULTIPLY_ADD', fissures, .66, self.math('MULTIPLY',relief,.34))
        if name == 'boilerplate':
            # Metre-space plate courses survive arbitrary Smart Project rotations.
            # The hold's vertical walls run along Blender X or Y, with Z up.
            xyz = self.node('SeparateXYZ', -1570, 1770)
            self.put(xyz.inputs[0], coord)
            x, y, z = xyz.outputs
            op = self.math
            level = op('ADD', z, 1)
            row = op('FLOOR', op('MULTIPLY', level, .5))
            run = op('MULTIPLY_ADD', row, 2, op('ADD', x, y))
            u = op('PINGPONG', run, 2)
            v = op('PINGPONG', level, 1)
            seam = op('MINIMUM', u, v)
            land = self.remap(seam, .012, .065, -680, 1770)
            lip = op('SUBTRACT', land, self.remap(seam, .066, .105, -460, 1770))
            along = op('PINGPONG', op('ADD', run, .25), .25)
            across = op('SUBTRACT', v, .162)
            radius2 = op('MULTIPLY_ADD', along, along, op('MULTIPLY', across, across))
            rivet = op('SUBTRACT', 1, self.remap(radius2, .00045, .0046, -240, 1770))
            # Oxide collects at rolled edges and bleeds vertically below fasteners.
            streaks = self.node('VectorMath', -1550, 2250)
            streaks.operation = 'MULTIPLY'
            self.put(streaks.inputs[0], coord)
            streaks.inputs[1].default_value = (5.2, 5.2, .54)
            coord = streaks.outputs[0]
            runoff = noise(1, 2220, .28)
            film = op('MULTIPLY_ADD', runoff, .35, op('MULTIPLY', mottling, .65))
            joint = op('SUBTRACT', 1, self.remap(seam, .025, .29, -860, 1970))
            oxide = self.remap(op('MULTIPLY_ADD', joint, .094, film), .535, .63, -620, 1970)
            polish = op('MAXIMUM', rivet, op('MULTIPLY', lip, .46))
            rust = self.mix(0x502b1c, deposit, body_factor, -380, 1970)
            plate = self.mix(low, rust, oxide, -170, 1970)
            raised = self.mix(plate, wear, op('MULTIPLY', polish, freckles), 45, 1970)
            self.color = self.mix(0x0c141b, raised, op('MULTIPLY', land, cavity), 270, 1970)
            self.metallic = op('MULTIPLY_ADD', oxide, -.74, metallic)
            self.roughness = op('ADD', op('MULTIPLY_ADD', oxide, .31, .35),
                                op('MULTIPLY_ADD', chip, .22, op('MULTIPLY', polish, -.14)))
            relief = op('ADD', op('MULTIPLY_ADD', land, .38, op('MULTIPLY', rivet, .61)),
                        op('MULTIPLY_ADD', oxide, -.11, op('MULTIPLY', relief, .16)))
        bump = self.node('Bump', 540, -230)
        bump.inputs['Strength'].default_value = .65
        bump.inputs['Distance'].default_value = .0065 if metallic else .006 if name in ('bark','wood') else .014
        if name == 'boilerplate':
            bump.inputs['Distance'].default_value = .047
        self.put(bump.inputs['Height'], relief)
        for pin, value in [('Base Color', self.color), ('Roughness', self.roughness), ('Metallic', self.metallic), ('Normal',bump.outputs['Normal'])]:
            self.put(self.surface.inputs[pin], value)
        self.channel('surface')

    def node(self, kind, x, y):
        n = self.tree.nodes.new('ShaderNode' + kind)
        n.location = (x,y)
        return n

    def put(self, socket, value):
        if isinstance(value,bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def remap(self, source, low, high, x, y):
        n = self.node('MapRange', x, y)
        n.clamp = True
        self.put(n.inputs[0], source)
        n.inputs[1].default_value = low
        n.inputs[2].default_value = high
        return n.outputs[0]

    def math(self, op, *values):
        self.xy += 1
        n = self.node('Math', -690 + (self.xy%5)*220, -790 - self.xy//5*235)
        n.operation = op
        for i, source in enumerate(values):
            self.put(n.inputs[i],source)
        return n.outputs[0]

    def mix(self, a, b, factor, x, y):
        n = self.node('MixRGB',x,y)
        self.put(n.inputs[0],factor)
        for socket, value in zip(n.inputs[1:], [a,b]):
            self.put(socket, linear(value) if isinstance(value,int) else value)
        return n.outputs[0]

    def projection_space(self, separate):
        # Keep procedural bump aligned with albedo while the normal pass
        # temporarily moves the sculpt away from neighbouring solids.
        if separate:
            self.rest = self.node('Attribute', -1680, 250)
            self.rest.attribute_name = 'BakePosition'
            source, target = self.object_coord, self.rest.outputs['Vector']
        else:
            source, target = self.rest.outputs['Vector'], self.object_coord
        for link in list(source.links):
            self.put(link.to_socket, target)
        if not separate:
            self.tree.nodes.remove(self.rest)

    def channel(self, channel):
        outputs={'albedo':self.color,'metallic':self.metallic,'wear':self.wear,'soil':self.soil}
        if channel in outputs:
            self.put(self.emit.inputs[0], outputs[channel])
            self.put(self.output.inputs[0],self.emit.outputs[0])
        else:
            self.put(self.output.inputs[0],self.surface.outputs[0])
